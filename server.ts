import "dotenv/config";
import express from "express";
import compression from "compression";
import path from "path";
import { fileURLToPath } from "url";
import fs from "fs";

// ESM/CJS compatibility for paths
const getDirname = () => {
  try {
    return path.dirname(fileURLToPath(import.meta.url));
  } catch {
    // @ts-ignore
    return __dirname;
  }
};

const __dirname = getDirname();

// Intercept global fetch so @jsquash/webp WASM codecs resolve from local node_modules when lazily invoked
const originalFetch = global.fetch;
global.fetch = async function (input: any, init: any) {
  const url =
    typeof input === "string"
      ? input
      : input instanceof URL
        ? input.toString()
        : input && input.url
          ? input.url
          : "";
  if (url && (url.endsWith(".wasm") || url.includes(".wasm"))) {
    const fileName = path.basename(url.split("?")[0]);
    let wasmPath = "";
    if (fileName.includes("dec")) {
      wasmPath = path.resolve("./node_modules/@jsquash/webp/codec/dec", fileName);
    } else if (fileName.includes("enc")) {
      wasmPath = path.resolve("./node_modules/@jsquash/webp/codec/enc", fileName);
    }

    if (wasmPath && fs.existsSync(wasmPath)) {
      const buffer = fs.readFileSync(wasmPath);
      return new Response(buffer, {
        headers: { "Content-Type": "application/wasm" },
      });
    }
  }
  return originalFetch(input, init);
} as any;

async function startServer() {
  const app = express();
  const isRunningBundledServer =
    import.meta.url.includes("/dist/") ||
    (typeof process !== "undefined" && Boolean(process.argv[1]) && process.argv[1].includes("/dist/"));
  const isProduction = process.env.NODE_ENV === "production" || isRunningBundledServer;

  // Resolve listen port safely:
  // 1) Explicit --port CLI flag wins.
  // 2) In development behind an nginx reverse proxy (where PORT === NGINX_PORT, e.g. 8080),
  //    avoid colliding with nginx and bind DEFAULT_APP_PORT (3000).
  // 3) In production (Cloud Run), honor PORT directly.
  const cliPortIdx = process.argv.indexOf("--port");
  const cliPort = cliPortIdx !== -1 ? Number(process.argv[cliPortIdx + 1]) : NaN;
  const envPort = Number(process.env.PORT);
  const nginxPort = Number(process.env.NGINX_PORT);
  const defaultAppPort = Number(process.env.DEFAULT_APP_PORT) || 3000;
  const PORT =
    Number.isFinite(cliPort) && cliPort > 0
      ? cliPort
      : !isProduction && Number.isFinite(nginxPort) && envPort === nginxPort
        ? defaultAppPort
        : Number.isFinite(envPort) && envPort > 0
          ? envPort
          : defaultAppPort;

  // Trust exactly 1 reverse proxy hop by default (Cloud Run Google Frontend) so req.ip cannot be spoofed via leftmost X-Forwarded-For
  const parsedTrustProxyHops = Number(process.env.TRUST_PROXY_HOPS ?? 1);
  app.set("trust proxy", Number.isFinite(parsedTrustProxyHops) && parsedTrustProxyHops >= 0 ? parsedTrustProxyHops : 1);

  // Initialize Vite dev server asynchronously AFTER port 3000 binds so startup probes never wait on Vite/esbuild bootstrap
  let vite: any = null;
  let viteInitPromise: Promise<any> | null = null;
  let httpServerRef: any = null;
  const ensureVite = (): Promise<any> => {
    if (isProduction) return Promise.resolve(null);
    if (vite) return Promise.resolve(vite);
    if (!viteInitPromise) {
      const hmrDisabled = process.env.DISABLE_HMR === "true";
      viteInitPromise = import("vite")
        .then(({ createServer: createViteServer }) =>
          createViteServer({
            plugins: hmrDisabled
              ? [
                  {
                    name: "skip-vite-hmr-ws-when-disabled",
                    enforce: "post",
                    transform(code: string, id: string) {
                      if (id.replace(/\\/g, "/").endsWith("/vite/dist/client/client.mjs")) {
                        const startMarker = "const transport = normalizeModuleRunnerTransport(";
                        const endMarker = "\n);\nlet willUnload = false;";
                        const startIdx = code.indexOf(startMarker);
                        const endIdx = startIdx !== -1 ? code.indexOf(endMarker, startIdx) : -1;
                        if (startIdx !== -1 && endIdx !== -1) {
                          return (
                            code.slice(0, startIdx) +
                            "const transport = normalizeModuleRunnerTransport({ async connect() {}, async disconnect() {}, send() {} });\nlet willUnload = false;" +
                            code.slice(endIdx + endMarker.length)
                          );
                        }
                      }
                      return null;
                    },
                  },
                ]
              : [],
            server: {
              middlewareMode: true,
              ...(hmrDisabled
                ? { hmr: false, ws: false }
                : httpServerRef
                  ? { hmr: { server: httpServerRef } }
                  : { hmr: false }),
              watch: {
                ignored: [
                  "**/dist/**",
                  "**/tests/**",
                  "**/server/**",
                  "**/docs/**",
                  "**/scripts/**",
                  "**/.aistudio/**",
                  "**/node_modules/**",
                ],
              },
            },
            appType: "spa",
          })
        )
        .then((instance) => {
          vite = instance;
          return instance;
        })
        .catch((err) => {
          viteInitPromise = null;
          throw err;
        });
    }
    return viteInitPromise;
  };

  // HTTP gzip/deflate compression for HTML, JS, CSS, and JSON payloads (automatically skips images/WebP)
  app.use(
    compression({
      threshold: 1024,
      filter: (req, res) => {
        if (req.headers["x-no-compression"]) return false;
        return compression.filter(req, res);
      },
    })
  );

  // Fast liveness probe responds immediately even during cold backend module loading
  let backendReady = false;
  let resolveBackendReady!: () => void;
  let rejectBackendReady!: (err: unknown) => void;
  const backendReadyPromise = new Promise<void>((resolve, reject) => {
    resolveBackendReady = resolve;
    rejectBackendReady = reject;
  });

  app.get("/api/health", (req, res, next) => {
    if (backendReady) return next();
    res.setHeader("Cache-Control", "no-store");
    res.status(200).json({ status: "ok", timestamp: new Date().toISOString() });
  });
  app.get("/api/livez", (req, res, next) => {
    if (backendReady) return next();
    res.setHeader("Cache-Control", "no-store");
    res.status(200).json({ status: "ok", timestamp: new Date().toISOString() });
  });

  // While backend routers finish cold-loading in the background:
  // - Dev SPA requests (/, /src/*, /@vite/*, etc.) go straight to Vite immediately.
  // - Backend/SSR requests (/api/*, /internal/*, /uploads/*, /share/*, /p/*) seamlessly await backendReadyPromise.
  app.use(async (req, res, next) => {
    if (backendReady) return next();
    const p = req.path;
    const needsBackend =
      p.startsWith("/api") ||
      p.startsWith("/internal") ||
      p.startsWith("/uploads") ||
      p.startsWith("/share/") ||
      p.startsWith("/p/");
    if (!needsBackend && !isProduction) {
      try {
        const viteServer = await ensureVite();
        if (viteServer) {
          viteServer.middlewares(req, res, next);
          return;
        }
      } catch (err) {
        return next(err);
      }
    }
    try {
      await backendReadyPromise;
      return next();
    } catch (err) {
      return next(err);
    }
  });

  // Bind port IMMEDIATELY (before loading heavy backend modules) so dev server & Cloud Run readiness probes never time out
  const server = app.listen(PORT, "0.0.0.0", () => {
    httpServerRef = server;
    console.log(`Server running on http://localhost:${PORT}`);
    if (!isProduction) {
      setImmediate(() => {
        void ensureVite().catch((err) => {
          console.error("[Server] Vite dev middleware initialization failed:", err);
        });
      });
    }
  });
  httpServerRef = server;

  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;
  server.requestTimeout = 300_000;

  server.on("clientError", (err: NodeJS.ErrnoException, socket) => {
    if (err?.code === "ECONNRESET" || !socket.writable) {
      return;
    }
    try {
      socket.end("HTTP/1.1 400 Bad Request\r\n\r\n");
    } catch {
      // ignore closed socket
    }
  });

  // Load backend modules concurrently right after port binding (runs in parallel with Vite warmup in dev)
  const [
    { assertProductionEnvironment },
    { ServerLifecycleController, registerHealthRoutes, attachGracefulShutdown },
    { PersistentStoreService },
    { resolveEffectiveRootDomain },
    { BillingManager },
    { TelemetryCollectorService },
    { PortalPublishingOrchestrator },
    { logger },
    { mwAuthentication },
    { mwPlatformAuthorization },
    { requireTenantContext },
    { requireModule, requireQuota },
    { requireWorkerOidc },
    { createRateLimiter },
    { mwObservability },
    { DailyQuotaTracker },
    { ProductionObservabilityService },
    { aiCallRouter, setupWebSocket },
    { setupBackgroundNotifications, registerNotificationRoutes },
    { internalWorkersRouter, workerAdminRouter },
    { portalsRouter },
    { mapsRouter },
    { tenantRouter },
    { platformRouter },
    { previewRouter },
    { migrationRouter },
    { storageRouter },
    { crmRouter },
    { automationRouter },
    { matchingRouter },
    { contractsAuthRouter, contractsPublicRouter },
    { onboardingRouter },
    { dashboardRouter },
    { agencyNewsRouter, publicNewsRouter },
    { academyRouter },
    { whatsappWebhookRouter, whatsappTenantRouter },
    { handleExtractBasic, handleExtractData, handleGenerateAiText },
    { createUploadsThumbnailMiddleware, handleProxyImage, handleUploadPhoto },
    { createEnhanceCoverAiHandler, createPollCoverBatchAiHandler, createSubmitCoverBatchAiHandler },
    { createRemoveGalleryWatermarksHandler },
    { createPublicShareHandlers },
    { handleParseListingHtml },
    { handleCrawl, handleCrawlBasic },
    { handleCrawlOlxLeads },
    { handleCrawlStoriaLeads },
    { handleCrawlPubli24Leads },
    { closeOlxPhoneBrowser },
  ] = await Promise.all([
    import("./src/core/env/svc_production-config"),
    import("./src/core/runtime/svc_server-lifecycle"),
    import("./src/core/database/svc_persistent-store"),
    import("./src/core/tenancy/svc_tenant-resolution"),
    import("./src/core/subscription/svc_billing-manager"),
    import("./src/core/telemetry/svc_telemetry-collector"),
    import("./src/core/portals/svc_portal-orchestrator"),
    import("./src/core/logger/logger"),
    import("./server/middleware/mw_authentication"),
    import("./server/middleware/mw_platform-authorization"),
    import("./server/middleware/mw_tenant-context"),
    import("./server/middleware/mw_entitlement"),
    import("./server/middleware/mw_worker-oidc"),
    import("./server/middleware/mw_rate-limiter"),
    import("./server/middleware/mw_observability"),
    import("./server/monitoring/svc_daily-quota-tracker"),
    import("./server/monitoring/svc_production-observability"),
    import("./server/ai-call/router"),
    import("./server/background-notifications"),
    import("./server/workers/rtr_internal-workers"),
    import("./server/portals/rtr_portals"),
    import("./server/maps/rtr_maps"),
    import("./server/tenant/rtr_tenant"),
    import("./server/platform/rtr_platform"),
    import("./server/preview/rtr_preview"),
    import("./server/migration/rtr_migration"),
    import("./server/storage/rtr_storage"),
    import("./server/crm/rtr_crm"),
    import("./server/automation/rtr_automation"),
    import("./server/matching/rtr_matching"),
    import("./server/contracts/rtr_contracts"),
    import("./server/onboarding/rtr_onboarding"),
    import("./server/dashboard/rtr_dashboard"),
    import("./server/news/rtr_news"),
    import("./server/academy/rtr_academy"),
    import("./server/whatsapp/rtr_whatsapp"),
    import("./server/ai/hdl_extraction-routes"),
    import("./server/media/hdl_upload-and-proxy"),
    import("./server/media/hdl_cover-ai-enhance"),
    import("./server/media/hdl_remove-watermarks"),
    import("./server/public-share/hdl_public-share-routes"),
    import("./server/scraping/svc_listing-parser"),
    import("./server/scraping/hdl_crawl-single"),
    import("./server/scraping/hdl_crawl-olx-leads"),
    import("./server/scraping/hdl_crawl-storia-leads"),
    import("./server/scraping/hdl_crawl-publi24-leads"),
    import("./server/utils/utl_olx-phone-extractor"),
  ]).catch((err) => {
    rejectBackendReady(err);
    throw err;
  });

  const lifecycle = new ServerLifecycleController("brokr-core-api");

  // Validate required environment configuration (fails fast in production if critical secrets are missing)
  assertProductionEnvironment();

  // Helper to reliably construct absolute canonical public URLs for SSR and OpenGraph tags
  function getBaseUrl(req: express.Request): string {
    const forwardedProto = req.headers["x-forwarded-proto"];
    const proto =
      typeof forwardedProto === "string"
        ? forwardedProto.split(",")[0].trim()
        : req.secure
          ? "https"
          : req.protocol || "https";

    const rawHost =
      req.headers["x-forwarded-host"] ||
      req.get("host") ||
      resolveEffectiveRootDomain();
    const cleanHost = (Array.isArray(rawHost) ? rawHost[0] : rawHost).trim();

    const isLocal = cleanHost.includes("localhost") || cleanHost.includes("127.0.0.1");
    const finalProto = isLocal ? proto : "https";
    return `${finalProto}://${cleanHost}`;
  }

  function getEffectiveIndexPath(): { path: string; isDist: boolean } {
    const distCandidates = [
      path.join(process.cwd(), "dist", "index.html"),
      path.join(__dirname, "dist", "index.html"),
      path.resolve("./dist/index.html"),
    ];
    for (const distCandidate of distCandidates) {
      if (fs.existsSync(distCandidate)) {
        return { path: distCandidate, isDist: true };
      }
    }
    return { path: path.join(process.cwd(), "index.html"), isDist: false };
  }

  // Operational observability & latency telemetry
  app.use(mwObservability);

  // Global Logging Middleware (logs API endpoints and main routes, skips internal module requests)
  app.use((req, _res, next) => {
    if (
      req.url.startsWith("/api") ||
      (!req.url.startsWith("/@") && !req.url.startsWith("/node_modules") && !req.url.startsWith("/src/"))
    ) {
      console.log(`${new Date().toISOString()} - ${req.method} ${req.url}`);
    }
    next();
  });

  // Rate limiters for high-cost / public endpoints
  const aiRouteLimiter = createRateLimiter({
    name: "ai-routes",
    windowMs: 60_000,
    maxRequests: 30,
  });
  const crawlRouteLimiter = createRateLimiter({
    name: "crawl-routes",
    windowMs: 60_000,
    maxRequests: 30,
  });
  const proxyImageLimiter = createRateLimiter({
    name: "proxy-image",
    windowMs: 60_000,
    maxRequests: 300,
  });
  const webhookLimiter = createRateLimiter({
    name: "billing-webhook",
    windowMs: 60_000,
    maxRequests: 120,
  });
  const mapsRouteLimiter = createRateLimiter({
    name: "maps-routes",
    windowMs: 60_000,
    maxRequests: 60,
  });
  const telemetryHeartbeatLimiter = createRateLimiter({
    windowMs: 60_000,
    maxRequests: 30,
    name: "telemetry_heartbeat",
  });

  // Legacy read-only /uploads path (never create local upload folders in production;
  // all new uploads persist exclusively to Cloud Storage via MediaPipelineService)
  const uploadsDir = path.resolve("./public/uploads");
  if (!isProduction && !fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }

  // Cap global JSON/form payloads at 2mb; keep larger parsers strictly scoped to media, contract, and listing HTML crawl routes
  const standardJsonParser = express.json({
    limit: "2mb",
    verify: (req: any, _res, buf) => {
      if (
        req.originalUrl === "/api/billing/webhook" ||
        (typeof req.originalUrl === "string" &&
          req.originalUrl.startsWith("/api/whatsapp/webhook"))
      ) {
        req.rawBody = buf;
      }
    },
  });
  const mediaUploadJsonParser = express.json({ limit: "50mb" });
  const contractUploadJsonParser = express.json({ limit: "15mb" });
  const crawlHtmlJsonParser = express.json({ limit: "20mb" });
  app.use((req, res, next) => {
    if (
      req.path === "/api/upload-photo" ||
      req.path === "/api/properties/remove-watermarks" ||
      req.path.startsWith("/api/storage")
    ) {
      return mediaUploadJsonParser(req, res, next);
    }
    if (
      req.path === "/api/tenant/branding/logo" ||
      req.path === "/api/platform/geo-grid/align-reference-image" ||
      req.path === "/api/whatsapp/send" ||
      req.path.startsWith("/api/contracts/") ||
      req.path.startsWith("/api/crm/contract_templates") ||
      req.path.startsWith("/api/crm/generated_contracts")
    ) {
      return contractUploadJsonParser(req, res, next);
    }
    if (
      req.path === "/api/crawl" ||
      req.path === "/api/parse-listing-html" ||
      req.path === "/api/platform/geo-grid/seismic-risk/parse"
    ) {
      return crawlHtmlJsonParser(req, res, next);
    }
    return standardJsonParser(req, res, next);
  });
  app.use(express.urlencoded({ extended: true, limit: "2mb" }));

  // =========================================================================
  // SECURITY & ROUTE MANIFEST
  // Every high-cost endpoint's auth, tenant, rate-limit, and quota chain is
  // declared explicitly below for single-file auditability.
  // =========================================================================

  // Legacy local uploads static serving with ?w= thumbnail resizing & path confinement
  app.use("/uploads", createUploadsThumbnailMiddleware(uploadsDir), express.static(uploadsDir));

  // Media upload & tenant-isolated Cloud Storage
  app.post("/api/upload-photo", ...requireTenantContext, requireQuota("storage_mb", 1), handleUploadPhoto);
  app.use("/api/storage", storageRouter);

  // Domain Feature Routers
  app.use("/api/onboarding", onboardingRouter);
  app.use("/api/ai-call", aiCallRouter);
  app.use("/api/tenant", tenantRouter);
  app.use("/api/tenant/automation", automationRouter);
  app.use("/api/tenant/matching", matchingRouter);
  app.use("/api/tenant/dashboard", dashboardRouter);
  app.use("/api/tenant/agency-news", agencyNewsRouter);
  app.use("/api/tenant/academy", academyRouter);
  app.use("/api/whatsapp/webhook", webhookLimiter, whatsappWebhookRouter);
  app.use("/api/whatsapp", whatsappTenantRouter);
  app.use("/api/news", publicNewsRouter);
  app.use("/api/crm", crmRouter);
  app.use("/api/contracts", contractsAuthRouter);
  app.use("/api/public/contracts", contractsPublicRouter);
  app.use("/api/platform", platformRouter);
  app.use("/api/platform/preview", previewRouter);
  app.use("/api/platform/migration", migrationRouter);
  app.use("/api/maps", mapsRouteLimiter, mapsRouter);

  // Billing Webhook Endpoint (verifies HMAC on rawBody; never falls back to mock in production)
  app.post("/api/billing/webhook", webhookLimiter, async (req: any, res) => {
    try {
      const stripeSig = req.headers["stripe-signature"] as string | undefined;
      const mockSig = req.headers["x-webhook-signature"] as string | undefined;
      const isProductionEnv = process.env.NODE_ENV === "production";

      if (isProductionEnv && !stripeSig) {
        return res.status(401).json({ error: "Missing stripe-signature header" });
      }

      const signature = stripeSig || mockSig || "";
      const provider = isProductionEnv || stripeSig ? "stripe" : "mock";
      const payloadForVerification = req.rawBody || JSON.stringify(req.body);

      const result = await BillingManager.processWebhook(payloadForVerification, signature, provider);
      res.json(result);
    } catch (err: any) {
      res.status(400).json({ error: err?.message || "Webhook processing failed" });
    }
  });

  // Notifications & Health/Readiness probes
  registerNotificationRoutes(app);
  registerHealthRoutes(app, lifecycle);

  // Dev Daily Quota Usage monitor endpoints (strictly RAM-backed: 0 Firestore reads, 0 AI tokens)
  app.get("/api/dev/quota-usage", mwAuthentication, (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json({ success: true, data: DailyQuotaTracker.getSnapshot() });
  });
  app.post("/api/dev/quota-usage", mwAuthentication, (req, res) => {
    const deltas = req.body?.clientDeltas;
    if (deltas && typeof deltas === "object") {
      DailyQuotaTracker.recordFirestoreOps({
        reads: Number(deltas.reads) || 0,
        writes: Number(deltas.writes) || 0,
        deletes: Number(deltas.deletes) || 0,
        source: "client",
      });
    }
    res.setHeader("Cache-Control", "no-store");
    res.json({ success: true, data: DailyQuotaTracker.getSnapshot() });
  });

  // Internal Workers, Outbox Admin & External Portal Publishing
  app.use("/internal/workers", internalWorkersRouter);
  app.use("/api/workers", workerAdminRouter);
  PortalPublishingOrchestrator.registerOutboxHandlers();
  app.use("/api/portals", portalsRouter);

  // Internal worker OIDC verification probe (Cloud Tasks / Cloud Scheduler SA authentication)
  app.post("/api/internal/workers/ping", requireWorkerOidc(), (req, res) => {
    res.json({
      success: true,
      data: {
        worker: req.workerIdentity?.email || null,
        audience: req.workerIdentity?.audience || null,
        timestamp: new Date().toISOString(),
      },
    });
  });

  // AI Extraction & Listing Copy Generation (tenant-scoped, module-gated, rate-limited, quota-enforced)
  app.post("/api/extract-basic", ...requireTenantContext, requireModule("mod_ai_extraction"), aiRouteLimiter, requireQuota("ai_requests", 1), handleExtractBasic);
  app.post("/api/extract-data", ...requireTenantContext, requireModule("mod_ai_extraction"), aiRouteLimiter, requireQuota("ai_requests", 1), handleExtractData);
  app.post("/api/generate-ai-text", ...requireTenantContext, requireModule("mod_ai_extraction"), aiRouteLimiter, requireQuota("ai_requests", 1), handleGenerateAiText);

  // Lightweight client telemetry heartbeat (PII-free, strictly capped)
  app.post("/api/telemetry/heartbeat", ...requireTenantContext, telemetryHeartbeatLimiter, (req, res) => {
    const sessionId = typeof req.body?.sessionId === "string" ? req.body.sessionId.trim() : "";
    const activeListeners = Number(req.body?.activeListeners || 0);
    const clientReadsDelta = Number(req.body?.clientReadsDelta || 0);

    if (!sessionId || sessionId.length > 64) {
      res.status(400).json({ success: false, error: "Invalid sessionId" });
      return;
    }

    TelemetryCollectorService.recordClientHeartbeat({
      tenantId: req.tenantContext!.tenantId,
      sessionId,
      activeListeners,
      clientReadsDelta,
    });
    res.status(204).end();
  });

  // Real-time browser runtime error ingestion (PII-free, rate-limited, works on public & app routes)
  const clientErrorLimiter = createRateLimiter({
    windowMs: 60_000,
    maxRequests: 30,
    name: "observability_client_error",
  });
  app.post("/api/observability/client-error", clientErrorLimiter, (req, res) => {
    const message = typeof req.body?.message === "string" ? req.body.message.trim() : "";
    if (!message || message.length > 2000) {
      res.status(400).json({ success: false, error: "Invalid error report payload" });
      return;
    }

    const lowerMsg = message.toLowerCase();
    if (
      lowerMsg.includes("websocket closed without opened") ||
      lowerMsg.includes("failed to connect to websocket") ||
      lowerMsg.includes("resizeobserver loop")
    ) {
      res.status(204).end();
      return;
    }

    const kindRaw = typeof req.body?.kind === "string" ? req.body.kind : "error";
    const kind =
      kindRaw === "unhandledrejection" || kindRaw === "react_boundary" ? kindRaw : "error";

    const group = ProductionObservabilityService.captureClientError({
      name: typeof req.body?.name === "string" ? req.body.name : undefined,
      message,
      stack: typeof req.body?.stack === "string" ? req.body.stack : undefined,
      route: typeof req.body?.route === "string" ? req.body.route : undefined,
      component: typeof req.body?.component === "string" ? req.body.component : undefined,
      release: typeof req.body?.release === "string" ? req.body.release : undefined,
      tenantId:
        req.tenantContext?.tenantId ||
        (typeof req.headers["x-tenant-id"] === "string"
          ? req.headers["x-tenant-id"].trim().slice(0, 64)
          : null),
      kind,
    });

    res.status(202).json({
      success: true,
      errorId: group.id,
      count: group.count,
    });
  });

  // Public Property Share, Token-Gated Media & OpenGraph SSR
  const publicShareHandlers = createPublicShareHandlers({
    uploadsDir,
    serverDir: __dirname,
    isProduction,
    ensureVite,
    getEffectiveIndexPath,
    getBaseUrl,
  });
  app.get("/api/public-property/:id", publicShareHandlers.handlePublicProperty);
  app.get("/api/public-image", proxyImageLimiter, publicShareHandlers.handlePublicImage);
  app.get(
    [
      "/api/og-image/:id/:version.jpg",
      "/api/og-image/:id/:version",
      "/api/og-image/:id.jpg",
      "/api/og-image/:id.png",
      "/api/og-image/:id",
    ],
    publicShareHandlers.handleOgImage
  );
  app.get(["/share/:id", "/p/:id"], publicShareHandlers.handleSharePage);

  // Listing HTML Parsing & Crawling (SSRF-validated, tenant-scoped, module-gated, quota-enforced)
  app.post("/api/parse-listing-html", ...requireTenantContext, requireModule("mod_ai_extraction"), crawlRouteLimiter, handleParseListingHtml);
  app.post("/api/crawl", ...requireTenantContext, requireModule("mod_ai_extraction"), crawlRouteLimiter, requireQuota("ai_requests", 1), handleCrawl);
  app.post("/api/crawl-olx-leads", mwAuthentication, mwPlatformAuthorization, crawlRouteLimiter, handleCrawlOlxLeads);
  app.post("/api/crawl-storia-leads", mwAuthentication, mwPlatformAuthorization, crawlRouteLimiter, handleCrawlStoriaLeads);
  app.post("/api/crawl-publi24-leads", mwAuthentication, mwPlatformAuthorization, crawlRouteLimiter, handleCrawlPubli24Leads);
  app.post("/api/crawl-basic", ...requireTenantContext, requireModule("mod_ai_extraction"), crawlRouteLimiter, requireQuota("ai_requests", 1), handleCrawlBasic);

  // Image Proxy & AI Cover Photo Enhancement
  app.get("/api/proxy-image", proxyImageLimiter, handleProxyImage);
  app.post(
    "/api/properties/remove-watermarks",
    ...requireTenantContext,
    crawlRouteLimiter,
    requireQuota("storage_mb", 1),
    createRemoveGalleryWatermarksHandler(uploadsDir)
  );
  app.post(
    "/api/properties/enhance-cover-ai",
    ...requireTenantContext,
    requireModule("mod_ai_extraction"),
    crawlRouteLimiter,
    createEnhanceCoverAiHandler(uploadsDir)
  );
  app.post(
    "/api/properties/enhance-cover-ai/batch",
    ...requireTenantContext,
    requireModule("mod_ai_extraction"),
    crawlRouteLimiter,
    createSubmitCoverBatchAiHandler(uploadsDir)
  );
  app.get(
    "/api/properties/enhance-cover-ai/batch/:jobId",
    ...requireTenantContext,
    requireModule("mod_ai_extraction"),
    crawlRouteLimiter,
    createPollCoverBatchAiHandler(uploadsDir)
  );

  // Prevent API fall-through to Vite/static fallback
  app.all("/api/*", (req, res) => {
    res.status(404).json({ error: `API route not found: ${req.method} ${req.originalUrl}` });
  });

  // Global error handler
  app.use((err: any, req: any, res: any, _next: any) => {
    console.error("Global crash handler:", err);
    const isPayloadTooLarge =
      err?.type === "entity.too.large" || err?.status === 413 || err?.statusCode === 413;
    const status = isPayloadTooLarge
      ? 413
      : typeof err?.statusCode === "number"
        ? err.statusCode
        : typeof err?.status === "number"
          ? err.status
          : 500;
    const code = isPayloadTooLarge
      ? "PAYLOAD_TOO_LARGE"
      : typeof err?.code === "string"
        ? err.code
        : "INTERNAL_ERROR";
    const message = isPayloadTooLarge
      ? "Datele trimise depășesc dimensiunea maximă permisă de server."
      : err?.message || "Internal server error";
    if (status >= 500) {
      ProductionObservabilityService.captureServerError(err, {
        method: req?.method,
        path: req?.path,
        statusCode: status,
        tenantId: req?.tenantContext?.tenantId ?? null,
      });
    }
    res.status(status).json({
      success: false,
      error: {
        code,
        message,
        timestamp: new Date().toISOString(),
      },
      details: message,
    });
  });

  // Resolve dist directory across multiple potential locations
  const candidateDistDirs = [
    path.join(process.cwd(), "dist"),
    path.join(__dirname, "dist"),
    path.resolve("./dist"),
  ];
  let distPath = "";
  for (const dir of candidateDistDirs) {
    if (fs.existsSync(path.join(dir, "index.html")) && fs.existsSync(path.join(dir, "assets"))) {
      distPath = dir;
      break;
    }
  }

  // Always serve static compiled hashed assets with 1-year immutable Cache-Control
  // and return an uncached 404 (never index.html) if an old post-deploy hash is requested
  if (distPath) {
    app.use(
      "/assets",
      express.static(path.join(distPath, "assets"), {
        maxAge: "1y",
        immutable: true,
        etag: true,
      })
    );
    if (isProduction) {
      app.use("/assets", (_req, res) => {
        res.setHeader("Cache-Control", "no-store");
        res.status(404).type("text/plain").send("Asset not found");
      });
    }
  }

  // In development, Vite handles on-the-fly compilation, module transformation, and SPA routing
  if (!isProduction) {
    app.use(async (req, res, next) => {
      try {
        const viteServer = await ensureVite();
        if (!viteServer) return next();
        viteServer.middlewares(req, res, next);
      } catch (err) {
        next(err);
      }
    });
  } else if (distPath) {
    app.use(
      express.static(distPath, {
        maxAge: "1h",
        setHeaders: (res, filePath) => {
          if (
            filePath.endsWith(".html") ||
            filePath.endsWith("sw.js") ||
            filePath.endsWith("registerSW.js") ||
            filePath.endsWith(".webmanifest") ||
            filePath.endsWith("manifest.json")
          ) {
            res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
          }
          if (filePath.endsWith(".webmanifest")) {
            res.setHeader("Content-Type", "application/manifest+json; charset=utf-8");
          }
        },
      })
    );
    app.get("*", (_req, res) => {
      res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  // Mark full backend route stack & lifecycle ready and release any queued requests
  lifecycle.markReady();
  backendReady = true;
  resolveBackendReady();

  // Warm core Firestore collections concurrently in the background without blocking startup
  void PersistentStoreService.hydrateFromFirestore([
    "automation_configs",
    "matching_configs",
    "platform_settings",
    "platform_audit_logs",
    "tenant_memberships",
    "subscription_plans",
    "subscriptions",
    "platform_cutover_config",
    "preview_sessions",
  ])
    .then((syncSummary) => {
      if (syncSummary.hydratedDocs > 0 || syncSummary.seededRemoteDocs > 0) {
        logger.info("Sincronizare Firestore la pornire finalizată", {
          module: "server",
          action: "firestore_startup_hydration",
          ...syncSummary,
        });
      }
    })
    .catch((err) => {
      logger.warn("Sincronizarea Firestore la pornire a fost omisă", {
        module: "server",
        action: "firestore_startup_hydration",
        reason: err instanceof Error ? err.message : String(err),
      });
    });

  // Setup WebSocket connections for AI phone call module
  setupWebSocket(server);

  // Initialize offline / background Web Push notification listener for upcoming viewings
  const stopBackgroundNotifications = setupBackgroundNotifications();

  // Start lightweight 5-minute Firestore telemetry rollup flusher (zero writes on idle)
  TelemetryCollectorService.startPeriodicFlusher();

  // Graceful SIGTERM/SIGINT draining for Cloud Run zero-downtime deploys and scaling
  attachGracefulShutdown({
    server,
    lifecycle,
    cleanupTasks: [
      {
        name: "telemetry-rollup-flusher",
        run: async () => {
          TelemetryCollectorService.stopPeriodicFlusher();
          await TelemetryCollectorService.flushRollups().catch(() => {});
        },
      },
      {
        name: "background-notifications",
        run: () => {
          if (typeof stopBackgroundNotifications === "function") {
            stopBackgroundNotifications();
          }
        },
      },
      {
        name: "olx-puppeteer-browser",
        run: async () => {
          await closeOlxPhoneBrowser();
        },
      },
      ...(!isProduction
        ? [
            {
              name: "vite-dev-server",
              run: async () => {
                if (vite) {
                  await vite.close();
                }
              },
            },
          ]
        : []),
    ],
  });
  process.on("unhandledRejection", (reason) => {
    logger.error("Unhandled promise rejection caught by process guard", reason, {
      module: "server",
      action: "unhandled_rejection",
    });
  });
}

startServer().catch((err) => {
  console.error("Fatal server startup error:", err);
  process.exit(1);
});
