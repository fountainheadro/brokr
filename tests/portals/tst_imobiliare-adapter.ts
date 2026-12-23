import assert from "node:assert/strict";
import http from "node:http";
import express from "express";
import { CrmTenantStoreService } from "../../src/core/crm/svc_crm-tenant-store";
import { TransactionalOutboxService } from "../../src/core/jobs/svc_transactional-outbox";
import {
  assertSafeImobiliareBaseUrl,
  ImobiliarePortalProvider,
} from "../../src/core/portals/adapters/adp_imobiliare-portal";
import {
  filterImobiliareDataPropertiesBySchema,
  mapCanonicalToImobiliarePayload,
  mapImobiliareRemoteErrorsToIssues,
  resolveImobiliareCategoryApi,
  validateForImobiliare,
} from "../../src/core/portals/mappers/map_imobiliare-taxonomy";
import { normalizeLeadToCanonicalSpecs } from "../../src/core/portals/svc_canonical-normalizer";
import { PortalCredentialsService } from "../../src/core/portals/svc_portal-credentials";
import { PortalPublishingOrchestrator } from "../../src/core/portals/svc_portal-orchestrator";
import { getPortalCatalogEntry } from "../../src/core/portals/cfg_portal-catalog";

const TENANT_A = "ten_imo_alpha";
const TENANT_B = "ten_imo_beta";

// Valid minimal 1x1 JPEG bytes for multipart upload verification
const TINY_JPEG_BUFFER = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01,
  0x00, 0x01, 0x00, 0x00, 0xff, 0xdb, 0x00, 0x43, 0x00, 0x08, 0x06, 0x06, 0x07, 0x06, 0x05, 0x08,
  0x07, 0x07, 0x07, 0x09, 0x09, 0x08, 0x0a, 0x0c, 0x14, 0x0d, 0x0c, 0x0b, 0x0b, 0x0c, 0x19, 0x12,
  0x13, 0x0f, 0x14, 0x1d, 0x1a, 0x1f, 0x1e, 0x1d, 0x1a, 0x1c, 0x1c, 0x20, 0x24, 0x2e, 0x27, 0x20,
  0x22, 0x2c, 0x23, 0x1c, 0x1c, 0x28, 0x37, 0x29, 0x2c, 0x30, 0x31, 0x34, 0x34, 0x34, 0x1f, 0x27,
  0x39, 0x3d, 0x38, 0x32, 0x3c, 0x2e, 0x33, 0x34, 0x32, 0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x01,
  0x00, 0x01, 0x01, 0x01, 0x11, 0x00, 0xff, 0xc4, 0x00, 0x14, 0x00, 0x01, 0x00, 0x00, 0x00, 0x00,
  0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x08, 0xff, 0xc4, 0x00, 0x14,
  0x10, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
  0x00, 0x00, 0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, 0xbf, 0x00, 0xff, 0xd9,
]);

interface MockImobiliareListing {
  id: number;
  uuid: string;
  custom_reference: string;
  state: "draft" | "online";
  path: string;
  payload: Record<string, any>;
  mediaUploads: number;
  revisions: number;
}

interface MockImobiliareState {
  listings: Map<string, MockImobiliareListing>;
  agents: Array<{ id: number; email: string; name: string; list_on_portal?: boolean }>;
  createdAgentsCount: number;
  oauthCalls: number;
  refreshCalls: number;
  lastOAuthContentType: string;
  nextTokenSeq: number;
  nextId: number;
  nextAgentId: number;
  activeTokens: Set<string>;
  activeRefreshTokens: Set<string>;
  injectFault:
    | "none"
    | "force_401_once"
    | "force_401_always"
    | "rate_limit_429_once"
    | "upstream_503_once"
    | "remote_422_validation";
}

async function startMockImobiliareServer(): Promise<{
  origin: string;
  state: MockImobiliareState;
  close: () => Promise<void>;
}> {
  const state: MockImobiliareState = {
    listings: new Map(),
    agents: [
      { id: 121, email: "agent.popescu@brokr-agency.ro", name: "Andrei Popescu", list_on_portal: true },
      { id: 122, email: "api@brokr-agency.ro", name: "Office Manager", list_on_portal: true },
    ],
    createdAgentsCount: 0,
    oauthCalls: 0,
    refreshCalls: 0,
    lastOAuthContentType: "",
    nextTokenSeq: 1,
    nextId: 5000,
    nextAgentId: 300,
    activeTokens: new Set(),
    activeRefreshTokens: new Set(),
    injectFault: "none",
  };

  const app = express();
  app.use(express.json());
  app.use(express.urlencoded({ extended: false }));

  // Serve sample image for binary multipart test download
  app.get("/sample-photo.jpg", (_req, res) => {
    res.setHeader("Content-Type", "image/jpeg");
    res.send(TINY_JPEG_BUFFER);
  });

  // OAuth2 Token & Refresh endpoint (/api/v1/auth/oauth/token)
  app.post("/api/v1/auth/oauth/token", (req, res) => {
    state.lastOAuthContentType = String(req.headers["content-type"] || "");
    const { username, password, grant_type, refresh_token } = req.body || {};

    if (grant_type === "refresh_token" && refresh_token) {
      state.refreshCalls++;
      if (state.activeRefreshTokens.has(refresh_token)) {
        const nextTok = `imo_tok_${state.nextTokenSeq++}`;
        const nextRef = `imo_ref_${state.nextTokenSeq}`;
        state.activeTokens.add(nextTok);
        state.activeRefreshTokens.add(nextRef);
        res.json({
          access_token: nextTok,
          refresh_token: nextRef,
          expires_in: 3600,
        });
        return;
      }
      res.status(401).json({ error: "invalid_grant", error_description: "Refresh token expired" });
      return;
    }

    state.oauthCalls++;
    if (
      (username === "DEMO99" || username === "api@brokr-agency.ro") &&
      password === "imo_secret_pass_2026"
    ) {
      const nextTok = `imo_tok_${state.nextTokenSeq++}`;
      const nextRef = `imo_ref_${state.nextTokenSeq}`;
      state.activeTokens.add(nextTok);
      state.activeRefreshTokens.add(nextRef);
      res.json({
        access_token: nextTok,
        refresh_token: nextRef,
        expires_in: 3600,
      });
      return;
    }

    res.status(401).json({ error: "invalid_client", error_description: "Invalid credentials" });
  });

  // Bearer Auth + Fault Middleware for /api/v3/*
  app.use("/api/v3", (req, res, next) => {
    const auth = String(req.headers.authorization || "");
    const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";

    if (state.injectFault === "force_401_always") {
      res.status(401).json({ message: "Unauthenticated" });
      return;
    }
    if (state.injectFault === "force_401_once") {
      state.injectFault = "none";
      res.status(401).json({ message: "Token expired" });
      return;
    }
    if (!token || !state.activeTokens.has(token)) {
      res.status(401).json({ message: "Unauthenticated" });
      return;
    }
    if (state.injectFault === "rate_limit_429_once") {
      state.injectFault = "none";
      res.setHeader("Retry-After", "2");
      res.status(429).json({ message: "Too Many Requests" });
      return;
    }
    if (state.injectFault === "upstream_503_once") {
      state.injectFault = "none";
      res.status(503).json({ message: "Service Unavailable" });
      return;
    }
    next();
  });

  // Agents
  app.get("/api/v3/agents", (_req, res) => {
    res.json({
      data: state.agents,
    });
  });

  app.post("/api/v3/agents/filters", (req, res) => {
    const email = String(req.body?.email || "").toLowerCase();
    const found = state.agents.find((a) => a.email.toLowerCase() === email);
    if (found) {
      res.json(found);
      return;
    }
    res.status(404).json({ message: "Agent not found" });
  });

  app.post("/api/v3/agents", (req, res) => {
    const { email, name, phones } = req.body || {};
    if (!email || !name || !Array.isArray(phones) || phones.length === 0) {
      res.status(422).json({ message: "Missing required agent fields" });
      return;
    }
    const created = {
      id: state.nextAgentId++,
      email: String(email),
      name: String(name),
      list_on_portal: true,
    };
    state.agents.push(created);
    state.createdAgentsCount++;
    res.json(created);
  });

  // Categories
  app.get("/api/v3/categories/listings", (_req, res) => {
    res.json({
      "102": { category_id: 2, offer_type: "SELL", name: "Apartament de vanzare" },
      "202": { category_id: 2, offer_type: "RENT", name: "Apartament de inchiriat" },
      "103": { category_id: 3, offer_type: "SELL", name: "Garsoniera de vanzare" },
      "203": { category_id: 3, offer_type: "RENT", name: "Garsoniera de inchiriat" },
      "106": { category_id: 6, offer_type: "SELL", name: "Casa/Vila de vanzare" },
      "206": { category_id: 6, offer_type: "RENT", name: "Casa/Vila de inchiriat" },
      "115": {
        category_id: 14,
        offer_type: "SELL",
        sub_category_tag: "COMMERCIAL_SPACES",
        name: "Spatii comerciale de vanzare",
      },
      "221": {
        category_id: 14,
        offer_type: "RENT",
        sub_category_tag: "OFFICES",
        name: "Birouri de inchiriat",
      },
    });
  });

  // Data Properties
  app.get("/api/v3/data-properties", (_req, res) => {
    res.json({
      data: {
        sell: {
          "2": {
            main: {
              usable_surface: { key: "usable_surface", type: "number" },
              total_usable_surface: { key: "total_usable_surface", type: "number" },
              built_area: { key: "built_area", type: "number" },
              bedroom_count: { key: "bedroom_count", type: "number" },
              bathroom_count: { key: "bathroom_count", type: "number" },
              floor_number: { key: "floor_number", type: "string" },
              number_of_floors: { key: "number_of_floors", type: "number" },
              year_built: { key: "year_built", type: "number" },
              compartmentalization_type: {
                key: "compartmentalization_type",
                return_type: "string",
                options: [
                  { label: "Decomandat", value: "detached" },
                  { label: "Semidecomandat", value: "semi-detached" },
                  { label: "Nedecomandat", value: "non-detached" },
                  { label: "Circular", value: "circular" },
                ],
              },
              construction_stage: {
                key: "construction_stage",
                return_type: "string",
                options: [
                  { label: "Finalizată", value: "completed" },
                  { label: "În construcție", value: "under-construction" },
                  { label: "La gri", value: "to-gray" },
                  { label: "La roșu", value: "to-red" },
                ],
              },
              housing_type: {
                key: "housing_type",
                return_type: "string",
                options: [
                  { label: "Apartament", value: "apartment" },
                  { label: "Penthouse", value: "penthouse" },
                ],
              },
              building_type: {
                key: "building_type",
                return_type: "string",
                options: [
                  { label: "Bloc", value: "apartment-building" },
                  { label: "Casă/Vilă", value: "house-villa" },
                ],
              },
              amenities_heating: {
                key: "amenities_heating",
                return_type: "array",
                options: [
                  { label: "Centrală proprie", value: "central-heating" },
                  { label: "Centrală imobil", value: "central-building" },
                  { label: "Termoficare", value: "district-heating" },
                  { label: "Calorifere", value: "radiators" },
                ],
              },
              amenities_conditioning: {
                key: "amenities_conditioning",
                return_type: "array",
                options: [{ label: "Aer condiționat", value: "air-conditioning" }],
              },
              commission_zero: { key: "commission_zero", return_type: "boolean" },
              hide_exact_location: { key: "hide_exact_location", return_type: "boolean" },
            },
          },
        },
        rent: {},
      },
    });
  });

  // Locations — mirrors real Imobiliare.ro hierarchy:
  // depth=1 Bucuresti (8608) -> depth=2 Sector 1..6 (33984..33989) -> depth=3 Titan (8825)
  app.get("/api/v3/locations", (_req, res) => {
    res.json([
      {
        id: 8608,
        title: "Bucuresti",
        titles: { en: "Bucuresti", ro: "Bucure&#537;ti" },
        slug: "bucuresti",
        depth: 1,
        parent_id: null,
      },
      { id: 8276, title: "Ilfov County", slug: "ilfov", depth: 1, parent_id: null },
      { id: 20, title: "Cluj", slug: "cluj", depth: 1, parent_id: null },
    ]);
  });

  app.get("/api/v3/locations/:id", (req, res) => {
    const id = Number(req.params.id);
    const fieldsParam = String(req.query.fields || "");
    const includeChildren = fieldsParam.includes("children");
    if (id === 8608) {
      res.json({
        data: [
          {
            id: 8608,
            title: "București",
            depth: 1,
            children: [
              { id: 33984, title: "Sector 1", slug: "bucuresti-sector-1", depth: 2, parent_id: 8608 },
              { id: 33985, title: "Sector 2", slug: "bucuresti-sector-2", depth: 2, parent_id: 8608 },
              { id: 33986, title: "Sector 3", slug: "bucuresti-sector-3", depth: 2, parent_id: 8608 },
              { id: 33987, title: "Sector 4", slug: "bucuresti-sector-4", depth: 2, parent_id: 8608 },
              { id: 33988, title: "Sector 5", slug: "bucuresti-sector-5", depth: 2, parent_id: 8608 },
              { id: 33989, title: "Sector 6", slug: "bucuresti-sector-6", depth: 2, parent_id: 8608 },
            ],
          },
        ],
      });
      return;
    }
    if (id === 33984) {
      res.json({
        data: [
          {
            id: 33984,
            title: "Sector 1",
            depth: 2,
            parent_id: 8608,
            ...(includeChildren
              ? {
                  children: [
                    { id: 8630, title: "Baneasa", slug: "bucuresti-sector-1-baneasa", depth: 3, parent_id: 33984 },
                  ],
                }
              : {}),
          },
        ],
      });
      return;
    }
    if (id === 33986) {
      res.json({
        data: [
          {
            id: 33986,
            title: "Sector 3",
            depth: 2,
            parent_id: 8608,
            ...(includeChildren
              ? {
                  children: [
                    { id: 8825, title: "Titan", slug: "bucuresti-sector-3-titan", depth: 3, parent_id: 33986 },
                    { id: 8627, title: "Baba Novac", slug: "bucuresti-sector-3-baba-novac", depth: 3, parent_id: 33986 },
                  ],
                }
              : {}),
          },
        ],
      });
      return;
    }
    if (id >= 33985 && id <= 33989) {
      res.json({
        data: [{ id, title: "Sector", depth: 2, parent_id: 8608, ...(includeChildren ? { children: [] } : {}) }],
      });
      return;
    }
    res.status(404).json({ message: "Location not found" });
  });

  // Listings CRUD
  app.post("/api/v3/listings", (req, res) => {
    if (state.injectFault === "remote_422_validation") {
      state.injectFault = "none";
      res.status(422).json({
        message: "The given data was invalid.",
        errors: {
          "data_properties.usable_surface": ["Suprafața utilă trebuie să fie mai mare de 10 mp."],
        },
      });
      return;
    }

    const body = req.body || {};
    const customRef = String(body.custom_reference || "").trim();
    if (!customRef || !body.location_id || !Array.isArray(body.agents) || body.agents.length === 0) {
      res.status(422).json({
        message: "Missing required fields",
        errors: { location_id: ["location_id is required"] },
      });
      return;
    }

    const id = state.nextId++;
    const uuid = `IMO${id}`;
    const rec: MockImobiliareListing = {
      id,
      uuid,
      custom_reference: customRef,
      state: "draft",
      path: `/oferta/apartament-test-${uuid}`,
      payload: body,
      mediaUploads: 0,
      revisions: 1,
    };
    state.listings.set(customRef, rec);
    res.json({
      id: rec.id,
      uuid: rec.uuid,
      state: rec.state,
      path: rec.path,
      price: body.price,
      title: body.title,
    });
  });

  app.get("/api/v3/listings/:customRef", (req, res) => {
    const rec = state.listings.get(req.params.customRef);
    if (!rec) {
      res.status(404).json({ message: "Listing not found" });
      return;
    }
    res.json({
      id: rec.id,
      uuid: rec.uuid,
      state: rec.state,
      path: rec.path,
      price: rec.payload.price,
      title: rec.payload.title,
    });
  });

  app.put("/api/v3/listings/:customRef", (req, res) => {
    const rec = state.listings.get(req.params.customRef);
    if (!rec) {
      res.status(404).json({ message: "Listing not found" });
      return;
    }
    rec.payload = req.body || rec.payload;
    rec.revisions++;
    res.json({
      id: rec.id,
      uuid: rec.uuid,
      state: rec.state,
      path: rec.path,
      price: rec.payload.price,
      title: rec.payload.title,
    });
  });

  app.delete("/api/v3/listings/:customRef", (req, res) => {
    state.listings.delete(req.params.customRef);
    res.status(204).send();
  });

  // Binary Multipart Media Upload
  app.post("/api/v3/listings/:customRef/medias", (req, res) => {
    const rec = state.listings.get(req.params.customRef);
    if (!rec) {
      res.status(404).json({ message: "Listing not found" });
      return;
    }
    const contentType = String(req.headers["content-type"] || "");
    assert.ok(contentType.includes("multipart/form-data"), "Expected multipart/form-data upload");
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)));
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("latin1");
      assert.ok(raw.includes('name="images[]"'), "Expected images[] multipart field");
      rec.mediaUploads++;
      res.json([
        {
          id: 9001,
          collection: "images",
          mime_type: "image/jpeg",
          order: 1,
          public_full_url: "https://imgs.imobiliare.ro/test/9001.jpg",
        },
      ]);
    });
  });

  // Promotions / Online-Draft Status
  app.get("/api/v3/listings/:customRef/promotions", (req, res) => {
    const rec = state.listings.get(req.params.customRef);
    if (!rec) {
      res.status(404).json({ message: "Listing not found" });
      return;
    }
    res.json({ status: rec.state });
  });

  app.post("/api/v3/listings/:customRef/promotions", (req, res) => {
    const rec = state.listings.get(req.params.customRef);
    if (!rec) {
      res.status(404).json({ message: "Listing not found" });
      return;
    }
    const nextStatus = req.body?.status;
    if (nextStatus === "online" || nextStatus === "draft") {
      rec.state = nextStatus;
    }
    res.json({ id: rec.id, uuid: rec.uuid, state: rec.state, path: rec.path });
  });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  assert.ok(addr && typeof addr === "object");
  const origin = `http://127.0.0.1:${addr.port}`;

  return {
    origin,
    state,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

function buildSampleLead(id: string, imageUrl: string, overrides?: Record<string, any>): Record<string, any> {
  return {
    id,
    propertyId: id,
    title: "Apartament 3 camere decomandat, zona Titan, centrala proprie, parcare",
    transactionType: "Vânzare",
    categoria: "Apartamente",
    price: "125000 EUR",
    zone: "Titan, Sector 3",
    rooms: "3 camere",
    baths: "2 băi",
    usefulArea: 74,
    floor: "Etaj 4",
    totalFloors: "8",
    constructionYear: "2018",
    compartimentare: "Decomandat",
    agentEmail: "agent.popescu@brokr-agency.ro",
    images: [imageUrl],
    docVersion: 1,
    extractedData: {
      description:
        "Apartament luminos de 3 camere decomandat situat in zona Titan, complet finisat, cu centrala proprie, aer conditionat, balcon generos si acces rapid catre metrou.",
      crmData: {
        localizare: {
          oras: "București",
          judet: "București",
          sector: "Sector 3",
          zona: "Titan",
          lat: 44.425,
          lng: 26.165,
        },
        caracteristici: {
          suprafete: { utila: 74, construita: 88.8 },
          alteDetalii: { stadiuConstructie: "Finalizata", anConstructie: 2018 },
        },
        utilitati: {
          generale: ["Apa", "Canalizare", "Gaz", "Curent"],
          sistemIncalzire: ["Centrala proprie", "Calorifere"],
          climatizare: ["Aer conditionat"],
        },
      },
    },
    ...(overrides || {}),
  };
}

async function runTests(): Promise<void> {
  process.env.PORTAL_CREDENTIALS_MASTER_KEY =
    "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
  process.env.PORTAL_CREDENTIALS_KEY_VERSION = "1";
  console.log("=== Imobiliare.ro Publishing API v3 Modular Adapter Tests ===");

  // 1. Catalog registration check
  const catalogEntry = getPortalCatalogEntry("imobiliare_ro");
  assert.ok(catalogEntry, "imobiliare_ro must exist in PORTAL_CATALOG");
  assert.equal(catalogEntry.status, "active");
  assert.ok(
    catalogEntry.credentialFields.some((f) => f.key === "username" && f.type === "text" && f.required)
  );
  assert.ok(catalogEntry.credentialFields.some((f) => f.key === "password" && f.secret && f.required));

  // 2. SSRF & HTTPS allowlist verification
  assert.equal(assertSafeImobiliareBaseUrl("https://www.imobiliare.ro/"), "https://www.imobiliare.ro");
  assert.equal(
    assertSafeImobiliareBaseUrl("https://imo-prop-staging-web.ringier.tech"),
    "https://imo-prop-staging-web.ringier.tech"
  );
  assert.throws(() => assertSafeImobiliareBaseUrl("https://evil.example.com"), /neautorizat/i);
  assert.throws(() => assertSafeImobiliareBaseUrl("http://www.imobiliare.ro"), /neautorizat/i);
  assert.throws(() => assertSafeImobiliareBaseUrl("https://169.254.169.254"), /neautorizat/i);
  assert.throws(() => assertSafeImobiliareBaseUrl("https://user:pass@www.imobiliare.ro"), /credențiale/i);
  console.log("[PASS] 1. Catalog & HTTPS host allowlist security checks");

  // 3. Pure taxonomy & validation checks
  const sampleLead = buildSampleLead("prop_imo_unit", "https://cdn.example.com/photo.jpg");
  const canonical = normalizeLeadToCanonicalSpecs(sampleLead);
  const validRes = validateForImobiliare(canonical, sampleLead);
  assert.equal(validRes.valid, true, `Expected valid property, got: ${JSON.stringify(validRes.issues)}`);

  const shortDescLead = buildSampleLead("prop_imo_short", "https://cdn.example.com/photo.jpg", {
    extractedData: {
      description: "Prea scurta",
      crmData: {
        localizare: { oras: "București", judet: "București", zona: "Titan" },
      },
    },
  });
  const invalidRes = validateForImobiliare(normalizeLeadToCanonicalSpecs(shortDescLead), shortDescLead);
  assert.equal(invalidRes.valid, false);
  assert.ok(invalidRes.issues.some((i) => i.code === "DESCRIPTION_TOO_SHORT"));

  const catRes = resolveImobiliareCategoryApi(canonical, sampleLead, {
    "102": { category_id: 2, offer_type: "SELL", name: "Apartament de vanzare" },
  });
  assert.equal(catRes.categoryApi, 102);
  assert.equal(catRes.offerType, "sell");

  const mappedPayload = mapCanonicalToImobiliarePayload({
    canonical,
    rawProperty: sampleLead,
    options: { locationId: 30024, agentIds: [121] },
  });
  assert.equal(mappedPayload.category_api, 102);
  assert.equal(mappedPayload.location_id, 30024);
  assert.deepEqual(mappedPayload.agents, [121]);
  assert.equal(mappedPayload.data_properties.commission_zero, false);
  assert.equal(mappedPayload.data_properties.compartmentalization_type, "detached");
  assert.equal((mappedPayload.data_properties as any).amenities_internet, undefined);

  const filtered = filterImobiliareDataPropertiesBySchema(
    {
      usable_surface: "74",
      unknown_key: "drop_me",
      compartmentalization_type: "detached",
    },
    {
      usable_surface: { key: "usable_surface" },
      compartmentalization_type: { key: "compartmentalization_type", options: ["detached"] },
    }
  );
  assert.equal(filtered.usable_surface, "74");
  assert.equal(filtered.unknown_key, undefined);

  const remoteIssues = mapImobiliareRemoteErrorsToIssues({
    message: "Invalid",
    errors: { "data_properties.usable_surface": ["Suprafața este invalidă."] },
  });
  assert.equal(remoteIssues[0]?.field, "usefulAreaSqm");
  console.log("[PASS] 2. Pure taxonomy, privacy, schema filtering & 422 error mapping");

  // 4. Full End-to-End Orchestrator & Mock Imobiliare v3 HTTP Server Contract Tests
  const mock = await startMockImobiliareServer();
  try {
    PortalPublishingOrchestrator.clearForTests([TENANT_A, TENANT_B]);
    TransactionalOutboxService.clearForTests();
    PortalPublishingOrchestrator.registerOutboxHandlers();

    const imoProvider = PortalPublishingOrchestrator.getImobiliareProviderForTests();
    imoProvider.setTestBaseOriginForTests(mock.origin);

    // 4a. testCredentials (bad & good with alphanumeric agency code username via JSON)
    const badCreds = await imoProvider.testCredentials({
      username: "DEMO99",
      password: "wrong_password",
    });
    assert.equal(badCreds.ok, false);

    const validCreds = {
      username: "DEMO99",
      password: "imo_secret_pass_2026",
      environment: "production",
    };
    const goodCreds = await imoProvider.testCredentials(validCreds);
    assert.equal(goodCreds.ok, true);
    assert.equal(goodCreds.accountLabel, "DEMO99");
    assert.ok(mock.state.lastOAuthContentType.includes("application/json"));
    assert.ok(goodCreds.message?.includes("2 agenți"));

    // 4b. Save encrypted credentials & enable imobiliare_ro for Tenant A only
    await PortalCredentialsService.saveConnection({
      tenantId: TENANT_A,
      providerId: "imobiliare_ro",
      accountLabel: "DEMO99",
      credentials: validCreds,
    });
    await PortalPublishingOrchestrator.updateTenantPortalSettings({
      tenantId: TENANT_A,
      enabledProviders: ["imobiliare_ro"],
      updatedBy: "owner@brokr-agency.ro",
    });

    const createdLead = await CrmTenantStoreService.create(
      TENANT_A,
      "leads",
      buildSampleLead("RP_IMO_01", `${mock.origin}/sample-photo.jpg`),
      "usr_imo_owner"
    );
    const propId = createdLead.id;

    // 4c. Publish end-to-end (POST /listings + multipart /medias + POST /promotions online)
    const pubReq = await PortalPublishingOrchestrator.requestPublishOrUpdate({
      tenantId: TENANT_A,
      propertyId: propId,
      providerId: "imobiliare_ro",
      requestedBy: "agent@brokr-agency.ro",
    });
    assert.equal(pubReq.accepted, true);
    await TransactionalOutboxService.processEventById(pubReq.outboxEventId!);

    const pubAfter = await PortalPublishingOrchestrator.getPublication(TENANT_A, propId, "imobiliare_ro");
    assert.equal(pubAfter?.status, "published");
    assert.equal(pubAfter?.externalListingId, propId);
    assert.ok(pubAfter?.externalUrl?.startsWith("https://www.imobiliare.ro/oferta/"));
    assert.equal(pubAfter?.providerMeta?.locationId, 8825);
    assert.deepEqual(pubAfter?.providerMeta?.agentIds, [121]);
    assert.equal(pubAfter?.providerMeta?.uploadedImagesCount, 1);

    const remoteListing = mock.state.listings.get(propId);
    assert.ok(remoteListing);
    assert.equal(remoteListing.state, "online");
    assert.equal(remoteListing.mediaUploads, 1);

    // 4d. Update + 401 automatic refresh_token recovery
    mock.state.injectFault = "force_401_once";
    await CrmTenantStoreService.update(TENANT_A, "leads", propId, {
      price: "129000 EUR",
    });
    const updReq = await PortalPublishingOrchestrator.requestPublishOrUpdate({
      tenantId: TENANT_A,
      propertyId: propId,
      providerId: "imobiliare_ro",
      requestedBy: "agent@brokr-agency.ro",
    });
    await TransactionalOutboxService.processEventById(updReq.outboxEventId!);
    assert.ok(mock.state.refreshCalls >= 1, "Expected automatic OAuth2 refresh_token call on 401");
    assert.equal(mock.state.listings.get(propId)?.revisions, 2);
    assert.equal(mock.state.listings.get(propId)?.payload.price, 129000);

    // 4e. Pause (sets draft via POST /promotions)
    const pauseReq = await PortalPublishingOrchestrator.requestPause({
      tenantId: TENANT_A,
      propertyId: propId,
      providerId: "imobiliare_ro",
      requestedBy: "agent@brokr-agency.ro",
    });
    await TransactionalOutboxService.processEventById(pauseReq.outboxEventId!);
    const pausedPub = await PortalPublishingOrchestrator.getPublication(TENANT_A, propId, "imobiliare_ro");
    assert.equal(pausedPub?.status, "paused");
    assert.equal(mock.state.listings.get(propId)?.state, "draft");

    // 4f. Sync status reflects live remote draft -> paused
    const synced = await PortalPublishingOrchestrator.syncStatus({
      tenantId: TENANT_A,
      propertyId: propId,
      providerId: "imobiliare_ro",
    });
    assert.equal(synced.status, "paused");

    // 4g. Withdraw (DELETE /listings/{custom_reference})
    const wdReq = await PortalPublishingOrchestrator.requestWithdraw({
      tenantId: TENANT_A,
      propertyId: propId,
      providerId: "imobiliare_ro",
      requestedBy: "agent@brokr-agency.ro",
    });
    await TransactionalOutboxService.processEventById(wdReq.outboxEventId!);
    const wdPub = await PortalPublishingOrchestrator.getPublication(TENANT_A, propId, "imobiliare_ro");
    assert.equal(wdPub?.status, "withdrawn");
    assert.equal(mock.state.listings.has(propId), false);

    // 4h. Remote 422 validation rejection (permanent, marks rejected with structured issues)
    const lead422 = await CrmTenantStoreService.create(
      TENANT_A,
      "leads",
      buildSampleLead("RP_IMO_422", `${mock.origin}/sample-photo.jpg`),
      "usr_imo_owner"
    );
    mock.state.injectFault = "remote_422_validation";
    const req422 = await PortalPublishingOrchestrator.requestPublishOrUpdate({
      tenantId: TENANT_A,
      propertyId: lead422.id,
      providerId: "imobiliare_ro",
      requestedBy: "agent@brokr-agency.ro",
    });
    await TransactionalOutboxService.processEventById(req422.outboxEventId!);
    const pub422 = await PortalPublishingOrchestrator.getPublication(TENANT_A, lead422.id, "imobiliare_ro");
    assert.equal(pub422?.status, "rejected");
    assert.ok(pub422?.validationErrors.some((e) => e.field === "usefulAreaSqm"));

    // 4i. Verify Tenant B cannot publish without opt-in
    const leadB = await CrmTenantStoreService.create(
      TENANT_B,
      "leads",
      buildSampleLead("RP_IMO_B", `${mock.origin}/sample-photo.jpg`),
      "usr_imo_beta"
    );
    await assert.rejects(
      () =>
        PortalPublishingOrchestrator.requestPublishOrUpdate({
          tenantId: TENANT_B,
          propertyId: leadB.id,
          providerId: "imobiliare_ro",
          requestedBy: "agent@tenant-b.ro",
        }),
      /nu este activat/i
    );

    // 4j. Auto-create missing agent via POST /api/v3/agents when ImoPro account was wiped (0 agents)
    mock.state.agents = [];
    imoProvider.clearRuntimeCachesForTests();
    const leadAutoAgent = await CrmTenantStoreService.create(
      TENANT_A,
      "leads",
      buildSampleLead("RP_IMO_AUTO_AGENT", `${mock.origin}/sample-photo.jpg`, {
        agentName: "Andrei Popescu",
        agentPhone: "0722123456",
      }),
      "usr_imo_owner"
    );
    const autoAgentReq = await PortalPublishingOrchestrator.requestPublishOrUpdate({
      tenantId: TENANT_A,
      propertyId: leadAutoAgent.id,
      providerId: "imobiliare_ro",
      requestedBy: "agent.popescu@brokr-agency.ro",
    });
    await TransactionalOutboxService.processEventById(autoAgentReq.outboxEventId!);
    const autoAgentPub = await PortalPublishingOrchestrator.getPublication(
      TENANT_A,
      leadAutoAgent.id,
      "imobiliare_ro"
    );
    assert.equal(autoAgentPub?.status, "published");
    assert.equal(mock.state.createdAgentsCount, 1);
    assert.deepEqual(autoAgentPub?.providerMeta?.agentIds, [300]);

    // 4k. Bucharest property WITHOUT sector & with composite zone ("București, Titan") resolves pure zone Titan (8825)
    const leadNoSector = await CrmTenantStoreService.create(
      TENANT_A,
      "leads",
      buildSampleLead("RP_IMO_NO_SECTOR", `${mock.origin}/sample-photo.jpg`, {
        zone: "București, Titan",
        agentName: "Andrei Popescu",
        agentPhone: "0722123456",
        extractedData: {
          description:
            "Apartament luminos de 3 camere decomandat situat in zona Titan, complet finisat, cu centrala proprie, aer conditionat, balcon generos si acces rapid catre metrou.",
          crmData: {
            localizare: {
              oras: "București",
              judet: "București",
              zona: "București, Titan",
              lat: 44.425,
              lng: 26.165,
            },
            caracteristici: {
              suprafete: { utila: 74, construita: 88.8 },
              alteDetalii: { stadiuConstructie: "Finalizata", anConstructie: 2018 },
            },
          },
        },
      }),
      "usr_imo_owner"
    );
    const noSectorReq = await PortalPublishingOrchestrator.requestPublishOrUpdate({
      tenantId: TENANT_A,
      propertyId: leadNoSector.id,
      providerId: "imobiliare_ro",
      requestedBy: "agent.popescu@brokr-agency.ro",
    });
    await TransactionalOutboxService.processEventById(noSectorReq.outboxEventId!);
    const noSectorPub = await PortalPublishingOrchestrator.getPublication(
      TENANT_A,
      leadNoSector.id,
      "imobiliare_ro"
    );
    assert.equal(noSectorPub?.status, "published");
    assert.equal(noSectorPub?.providerMeta?.locationId, 8825);

    // 4l. Standalone provider direct instantiation check (proves full modularity)
    const standalone = new ImobiliarePortalProvider({ baseOriginOverrideForTests: mock.origin });
    assert.equal(standalone.providerId, "imobiliare_ro");

    console.log("[PASS] 3. End-to-end OAuth2 JSON, refresh-on-401, auto-agent creation, publish, multipart medias, update, pause, sync, withdraw, 422 rejection & tenant isolation");
  } finally {
    PortalPublishingOrchestrator.clearForTests([TENANT_A, TENANT_B]);
    await mock.close();
  }

  console.log("=== ALL IMOBILIARE.RO API V3 TESTS PASSED ===");
}

runTests().catch((err) => {
  console.error("Imobiliare.ro API v3 tests FAILED:", err);
  process.exit(1);
});
