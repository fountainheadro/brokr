/**
 * Matching System — Phase 7 Final Security Audit, HTTP API Integration & Edge-Case Suite
 *
 * Verifies:
 * A. HTTP Express integration (real `platformMatchingRouter` + `matchingRouter` + auth/RBAC/tenancy/entitlement middleware):
 *    1. Unauthenticated requests -> 401
 *    2. Non-Super-Admin access to `/api/platform/matching/*` -> 403
 *    3. Tenant missing `mod_matching` -> 403
 *    4. Vertical subscription isolation: `mod_matching + mod_rentals` (without `mod_sales`) -> 200 on `rent`, 403 on `sale`
 *    5. Input validation hardening: invalid scope, invalid `cerereId`/`propertyId`, invalid status, invalid/oversized `note` -> 400
 *    6. Strict cross-tenant isolation: Tenant Beta cannot read diagnostics or mutate decisions for Tenant Alpha's records (404)
 *    7. Live Super Admin configuration update (`PUT /api/platform/matching/configs/rent`) immediately alters workspace
 *       evaluation without affecting `sale` scope; `POST .../rent/reset` restores defaults independently
 *    8. Workflow decision persistence via HTTP `PUT /api/tenant/matching/decisions/:scope` reflected in subsequent workspace reads
 * B. Exhaustive Matching Engine operator edge cases:
 *    9. `tenant_profile_compat`, `tenant_pets_compat`, `tenant_smokers_compat`, `sale_acquisition_compat`
 *   10. `eq` / `eq_norm` diacritic/whitespace normalization with ZERO fuzzy matching (`Decomandat` !== `Semidecomandat`)
 *   11. Round 3 & Round 4 eliminatory promotion stops immediately in that round with `overallScore: null`
 * C. Static security & hardening audits:
 *   12. `sanitizeSafeMatchingMediaUrl` blocks dangerous protocols (`javascript:`, `data:`, protocol-relative `//`)
 *   13. Zero `localStorage`, `sessionStorage`, `dangerouslySetInnerHTML`, or `.innerHTML` across all Matching source files
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import express from "express";

import { mwAuthentication } from "../../server/middleware/mw_authentication";
import { mwPlatformAuthorization } from "../../server/middleware/mw_platform-authorization";
import { platformMatchingRouter } from "../../server/platform/rtr_platform-matching";
import { matchingRouter } from "../../server/matching/rtr_matching";
import { SubscriptionService } from "../../src/core/subscription/svc_subscription";
import { CrmTenantStoreService } from "../../src/core/crm/svc_crm-tenant-store";
import { MatchingConfigRepository } from "../../src/core/matching/repo_matching-config";
import {
  createDefaultMatchingConfigRecord,
  getMatchingAttributeMap,
} from "../../src/core/matching/cfg_matching-catalog";
import { evaluateMatchingProperty } from "../../src/core/matching/svc_matching-engine";
import { moveMatchingAttributeToRound } from "../../src/core/matching/svc_matching-rule-ops";
import { sanitizeSafeMatchingMediaUrl } from "../../src/core/matching/svc_matching-extractor";
import type {
  MatchingAttributeRule,
  MatchingEntitySnapshot,
  MatchingScope,
} from "../../src/core/matching/typ_matching";
import type { Lead } from "../../src/services/leadsService";

const TENANT_ALPHA = "ten_agency_a";
const TENANT_BETA = "ten_agency_b";
const ALPHA_HOST = "crm.agency-alpha.ro";
const BETA_HOST = "crm.agency-beta.ro";

const TOKEN_SUPER_ADMIN = "mock_usr_super_admin";
const TOKEN_ALPHA_OWNER = "token_usr_alpha_owner";
const TOKEN_BETA_OWNER = "token_usr_beta_owner";

let passed = 0;

async function runCase(name: string, fn: () => Promise<void> | void): Promise<void> {
  try {
    await fn();
    passed++;
    console.log(`✅ [PASS] ${name}`);
  } catch (err) {
    console.error(`❌ [FAIL] ${name}`);
    throw err;
  }
}

function toggleEliminatory(
  rules: readonly MatchingAttributeRule[],
  attributeId: string,
  isEliminatory: boolean
): MatchingAttributeRule[] {
  return rules.map((r) =>
    r.attributeId === attributeId ? { ...r, isEliminatory } : { ...r }
  );
}

function makeSnapshot(
  scope: MatchingScope,
  _kind: "cerere" | "property",
  id: string,
  values: Record<string, unknown>
): MatchingEntitySnapshot {
  return {
    id,
    scope,
    values,
  };
}

function buildLeadFixture(overrides: Partial<Lead>): Lead {
  const now = new Date().toISOString();
  return {
    id: overrides.id || `lead_${Math.random().toString(36).slice(2, 8)}`,
    propertyId: overrides.propertyId || "RR9001",
    entityKind: overrides.entityKind || "cerere",
    title: overrides.title || "Test Fixture",
    source: "CRM",
    status: "Nou",
    createdAt: now,
    updatedAt: now,
    ...overrides,
  } as Lead;
}

async function apiRequest(
  baseUrl: string,
  method: string,
  urlPath: string,
  options: {
    token?: string;
    tenantHost?: string;
    body?: unknown;
  } = {}
): Promise<{ status: number; json: any }> {
  const headers: Record<string, string> = {
    Accept: "application/json",
  };
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  if (options.tenantHost) {
    headers["X-Tenant-Override"] = options.tenantHost;
  }
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const text = await res.text();
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }
  return { status: res.status, json };
}

function collectFilesRecursive(dirPath: string): string[] {
  if (!fs.existsSync(dirPath)) return [];
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  const results: string[] = [];
  for (const entry of entries) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFilesRecursive(full));
    } else if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

async function main(): Promise<void> {
  console.log("========================================================================");
  console.log("🛡️  MATCHING PHASE 7 — FINAL SECURITY AUDIT, HTTP API & EDGE-CASE SUITE");
  console.log("========================================================================");

  // Reset configs cleanly before starting
  await MatchingConfigRepository.resetConfigAsync("rent", "phase7@brokr.ro");
  await MatchingConfigRepository.resetConfigAsync("sale", "phase7@brokr.ro");

  // Spin up ephemeral Express app mounting real production Matching routers + middleware
  const app = express();
  app.use(express.json());
  app.use("/api/platform/matching", mwAuthentication, mwPlatformAuthorization, platformMatchingRouter);
  app.use("/api/tenant/matching", matchingRouter);

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const address = server.address();
  assert.ok(address && typeof address === "object", "Failed to bind ephemeral HTTP server");
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    // Seed Tenant Alpha & Tenant Beta CRM leads (rent + sale)
    const alphaRentCerereId = "p7_alpha_cer_rent_1";
    const alphaRentPropLiftYesId = "p7_alpha_prop_rent_lift_yes";
    const alphaRentPropLiftNoId = "p7_alpha_prop_rent_lift_no";
    const alphaSaleCerereId = "p7_alpha_cer_sale_1";
    const alphaSalePropId = "p7_alpha_prop_sale_1";
    const betaRentCerereId = "p7_beta_cer_rent_1";

    const seedLeads: Array<{ tenantId: string; lead: Lead }> = [
      {
        tenantId: TENANT_ALPHA,
        lead: buildLeadFixture({
          id: alphaRentCerereId,
          propertyId: "RR7001",
          entityKind: "cerere",
          transactionType: "Închiriere",
          categoria: "Apartamente",
          title: "Cerere 2 camere Floreasca",
          price: "900 EUR",
          zone: "Floreasca",
          rooms: "2 camere",
          ownerName: "Andrei Ionescu",
          criteriiFormular: {
            propertyCity: "București",
            buildingType: "Apartament",
            lift: "Da",
          } as unknown as Lead["criteriiFormular"],
        }),
      },
      {
        tenantId: TENANT_ALPHA,
        lead: buildLeadFixture({
          id: alphaRentPropLiftYesId,
          propertyId: "RP7001",
          entityKind: "property",
          transactionType: "Închiriere",
          categoria: "Apartamente",
          status: "Portofoliu",
          title: "Apartament 2 camere Floreasca cu lift",
          price: "850 EUR",
          zone: "Floreasca",
          rooms: "2 camere",
          criteriiFormular: {
            propertyCity: "București",
            buildingType: "Apartament",
            lift: "Da",
          } as unknown as Lead["criteriiFormular"],
        }),
      },
      {
        tenantId: TENANT_ALPHA,
        lead: buildLeadFixture({
          id: alphaRentPropLiftNoId,
          propertyId: "RP7002",
          entityKind: "property",
          transactionType: "Închiriere",
          categoria: "Apartamente",
          status: "Portofoliu",
          title: "Apartament 2 camere Floreasca fara lift",
          price: "800 EUR",
          zone: "Floreasca",
          rooms: "2 camere",
          criteriiFormular: {
            propertyCity: "București",
            buildingType: "Apartament",
            lift: "Nu",
          } as unknown as Lead["criteriiFormular"],
        }),
      },
      {
        tenantId: TENANT_ALPHA,
        lead: buildLeadFixture({
          id: alphaSaleCerereId,
          propertyId: "SR7001",
          entityKind: "cerere",
          transactionType: "Vânzare",
          categoria: "Apartamente",
          title: "Cerere vanzare 3 camere Aviatiei",
          price: "210000 EUR",
          zone: "Aviatiei",
          rooms: "3 camere",
          ownerName: "Elena Popescu",
          criteriiFormular: {
            propertyCity: "București",
            buildingType: "Apartament",
          } as unknown as Lead["criteriiFormular"],
        }),
      },
      {
        tenantId: TENANT_ALPHA,
        lead: buildLeadFixture({
          id: alphaSalePropId,
          propertyId: "SP7001",
          entityKind: "property",
          transactionType: "Vânzare",
          categoria: "Apartamente",
          status: "Portofoliu",
          title: "Apartament 3 camere Aviatiei vanzare",
          price: "195000 EUR",
          zone: "Aviatiei",
          rooms: "3 camere",
          criteriiFormular: {
            propertyCity: "București",
            buildingType: "Apartament",
          } as unknown as Lead["criteriiFormular"],
        }),
      },
      {
        tenantId: TENANT_BETA,
        lead: buildLeadFixture({
          id: betaRentCerereId,
          propertyId: "RR8001",
          entityKind: "cerere",
          transactionType: "Închiriere",
          categoria: "Apartamente",
          title: "Cerere Beta 2 camere Pipera",
          price: "750 EUR",
          zone: "Pipera",
          rooms: "2 camere",
          ownerName: "Mihai Beta",
          criteriiFormular: {
            propertyCity: "București",
            buildingType: "Apartament",
          } as unknown as Lead["criteriiFormular"],
        }),
      },
    ];

    for (const item of seedLeads) {
      await CrmTenantStoreService.create(item.tenantId, "leads", item.lead, "phase7_test_actor");
    }

    // ------------------------------------------------------------------------
    // 1. Unauthenticated requests -> 401
    // ------------------------------------------------------------------------
    await runCase("HTTP 1: Unauthenticated requests to platform & tenant Matching routes return 401", async () => {
      const r1 = await apiRequest(baseUrl, "GET", "/api/platform/matching/configs");
      assert.equal(r1.status, 401);
      assert.equal(r1.json?.success, false);

      const r2 = await apiRequest(baseUrl, "GET", "/api/tenant/matching/workspace/rent", {
        tenantHost: ALPHA_HOST,
      });
      assert.equal(r2.status, 401);
      assert.equal(r2.json?.success, false);
    });

    // ------------------------------------------------------------------------
    // 2. Non-Super-Admin access to platform Matching builder API -> 403
    // ------------------------------------------------------------------------
    await runCase("HTTP 2: Agency owner (non-Super-Admin) is denied (403) on /api/platform/matching/*", async () => {
      const getRes = await apiRequest(baseUrl, "GET", "/api/platform/matching/configs/rent", {
        token: TOKEN_ALPHA_OWNER,
      });
      assert.equal(getRes.status, 403);

      const putRes = await apiRequest(baseUrl, "PUT", "/api/platform/matching/configs/rent", {
        token: TOKEN_ALPHA_OWNER,
        body: { attributes: [] },
      });
      assert.equal(putRes.status, 403);

      const resetRes = await apiRequest(baseUrl, "POST", "/api/platform/matching/configs/rent/reset", {
        token: TOKEN_ALPHA_OWNER,
      });
      assert.equal(resetRes.status, 403);
    });

    // ------------------------------------------------------------------------
    // 3. Tenant without `mod_matching` -> 403
    // ------------------------------------------------------------------------
    await runCase("HTTP 3: Tenant without mod_matching is denied (403 MODULE_DISABLED) on Matching workspace", async () => {
      await SubscriptionService.updateCustomModulesAsync(
        TENANT_ALPHA,
        {
          moduleOverrideMode: "exact",
          customModules: ["mod_rentals", "mod_sales"],
          disabledModules: [],
        },
        "phase7@brokr.ro"
      );

      const res = await apiRequest(baseUrl, "GET", "/api/tenant/matching/workspace/rent", {
        token: TOKEN_ALPHA_OWNER,
        tenantHost: ALPHA_HOST,
      });
      assert.equal(res.status, 403);
      assert.equal(res.json?.error?.code, "MODULE_DISABLED");
    });

    // ------------------------------------------------------------------------
    // 4. Vertical subscription isolation: mod_matching + mod_rentals ONLY -> rent=200, sale=403
    // ------------------------------------------------------------------------
    await runCase(
      "HTTP 4: Vertical module isolation — mod_matching + mod_rentals allows rent (200) and blocks sale (403)",
      async () => {
        await SubscriptionService.updateCustomModulesAsync(
          TENANT_ALPHA,
          {
            moduleOverrideMode: "exact",
            customModules: ["mod_matching", "mod_rentals"],
            disabledModules: [],
          },
          "phase7@brokr.ro"
        );

        const rentRes = await apiRequest(baseUrl, "GET", "/api/tenant/matching/workspace/rent", {
          token: TOKEN_ALPHA_OWNER,
          tenantHost: ALPHA_HOST,
        });
        assert.equal(rentRes.status, 200);
        assert.equal(rentRes.json?.success, true);
        assert.equal(rentRes.json?.data?.scope, "rent");

        const saleRes = await apiRequest(baseUrl, "GET", "/api/tenant/matching/workspace/sale", {
          token: TOKEN_ALPHA_OWNER,
          tenantHost: ALPHA_HOST,
        });
        assert.equal(saleRes.status, 403);
        assert.equal(saleRes.json?.error?.code, "MODULE_DISABLED");
        assert.equal(saleRes.json?.error?.details?.moduleId, "mod_sales");

        const saleConfigRes = await apiRequest(baseUrl, "GET", "/api/tenant/matching/config/sale", {
          token: TOKEN_ALPHA_OWNER,
          tenantHost: ALPHA_HOST,
        });
        assert.equal(saleConfigRes.status, 403);
      }
    );

    // Enable both verticals for Alpha & Beta for subsequent tests
    await SubscriptionService.updateCustomModulesAsync(
      TENANT_ALPHA,
      {
        moduleOverrideMode: "exact",
        customModules: ["mod_matching", "mod_rentals", "mod_sales"],
        disabledModules: [],
      },
      "phase7@brokr.ro"
    );
    await SubscriptionService.updateCustomModulesAsync(
      TENANT_BETA,
      {
        moduleOverrideMode: "exact",
        customModules: ["mod_matching", "mod_rentals", "mod_sales"],
        disabledModules: [],
      },
      "phase7@brokr.ro"
    );

    // ------------------------------------------------------------------------
    // 5. Input validation hardening (scope, IDs, status, note)
    // ------------------------------------------------------------------------
    await runCase("HTTP 5: Strict input validation rejects invalid scope, unsafe IDs, invalid status, and oversized/non-string notes", async () => {
      const badScope = await apiRequest(baseUrl, "GET", "/api/tenant/matching/workspace/all", {
        token: TOKEN_ALPHA_OWNER,
        tenantHost: ALPHA_HOST,
      });
      assert.equal(badScope.status, 400);

      const badCerereId = await apiRequest(baseUrl, "GET", "/api/tenant/matching/diagnostics/rent/$gt_bad", {
        token: TOKEN_ALPHA_OWNER,
        tenantHost: ALPHA_HOST,
      });
      assert.equal(badCerereId.status, 400);

      const badPropId = await apiRequest(baseUrl, "PUT", "/api/tenant/matching/decisions/rent", {
        token: TOKEN_ALPHA_OWNER,
        tenantHost: ALPHA_HOST,
        body: {
          cerereId: alphaRentCerereId,
          propertyId: "../evil",
          status: "Propuse",
        },
      });
      assert.equal(badPropId.status, 400);

      const badStatus = await apiRequest(baseUrl, "PUT", "/api/tenant/matching/decisions/rent", {
        token: TOKEN_ALPHA_OWNER,
        tenantHost: ALPHA_HOST,
        body: {
          cerereId: alphaRentCerereId,
          propertyId: alphaRentPropLiftYesId,
          status: "hacked_status",
        },
      });
      assert.equal(badStatus.status, 400);

      const nonStringNote = await apiRequest(baseUrl, "PUT", "/api/tenant/matching/decisions/rent", {
        token: TOKEN_ALPHA_OWNER,
        tenantHost: ALPHA_HOST,
        body: {
          cerereId: alphaRentCerereId,
          propertyId: alphaRentPropLiftYesId,
          status: "Propuse",
          note: { injected: true },
        },
      });
      assert.equal(nonStringNote.status, 400);

      const oversizedNote = await apiRequest(baseUrl, "PUT", "/api/tenant/matching/decisions/rent", {
        token: TOKEN_ALPHA_OWNER,
        tenantHost: ALPHA_HOST,
        body: {
          cerereId: alphaRentCerereId,
          propertyId: alphaRentPropLiftYesId,
          status: "Propuse",
          note: "x".repeat(501),
        },
      });
      assert.equal(oversizedNote.status, 400);
    });

    // ------------------------------------------------------------------------
    // 6. Strict cross-tenant isolation (Tenant Beta cannot touch Tenant Alpha's records)
    // ------------------------------------------------------------------------
    await runCase("HTTP 6: Cross-tenant isolation blocks Tenant Beta from reading diagnostics or mutating decisions for Tenant Alpha", async () => {
      const diagRes = await apiRequest(
        baseUrl,
        "GET",
        `/api/tenant/matching/diagnostics/rent/${alphaRentCerereId}`,
        {
          token: TOKEN_BETA_OWNER,
          tenantHost: BETA_HOST,
        }
      );
      assert.equal(diagRes.status, 404);

      const decRes = await apiRequest(baseUrl, "PUT", "/api/tenant/matching/decisions/rent", {
        token: TOKEN_BETA_OWNER,
        tenantHost: BETA_HOST,
        body: {
          cerereId: alphaRentCerereId,
          propertyId: alphaRentPropLiftYesId,
          status: "Propuse",
          note: "Cross-tenant attempt",
        },
      });
      assert.equal(decRes.status, 404);

      // Tenant Beta's workspace must never return Tenant Alpha's properties/requests
      const betaWs = await apiRequest(baseUrl, "GET", "/api/tenant/matching/workspace/rent", {
        token: TOKEN_BETA_OWNER,
        tenantHost: BETA_HOST,
      });
      assert.equal(betaWs.status, 200);
      const betaCerereIds = (betaWs.json?.data?.cereri || []).map((c: any) => c.id);
      assert.ok(!betaCerereIds.includes(alphaRentCerereId), "Tenant Beta workspace leaked Tenant Alpha cerere");
    });

    // ------------------------------------------------------------------------
    // 7. Live Super Admin config update immediately reflects in workspace without touching `sale`
    // ------------------------------------------------------------------------
    await runCase(
      "HTTP 7: Super Admin PUT /configs/rent immediately alters rent evaluation without touching sale; independent reset works",
      async () => {
        // Baseline: both Alpha rent properties (with and without lift) are eligible because lift is Round 3 preferential
        const baselineWs = await apiRequest(baseUrl, "GET", "/api/tenant/matching/workspace/rent", {
          token: TOKEN_ALPHA_OWNER,
          tenantHost: ALPHA_HOST,
        });
        assert.equal(baselineWs.status, 200);
        const baselineEligibleIds = (baselineWs.json.data.matches || [])
          .filter((m: any) => m.cerereId === alphaRentCerereId)
          .map((m: any) => m.propertyId);
        assert.ok(baselineEligibleIds.includes(alphaRentPropLiftYesId));
        assert.ok(baselineEligibleIds.includes(alphaRentPropLiftNoId));

        // Capture sale config version before modifying rent
        const saleCfgBefore = await apiRequest(baseUrl, "GET", "/api/platform/matching/configs/sale", {
          token: TOKEN_SUPER_ADMIN,
        });
        assert.equal(saleCfgBefore.status, 200);
        const saleVersionBefore = saleCfgBefore.json.data.config.version;

        // Super Admin moves `rent_attr_lift` to Round 1 (within its own section) and marks it eliminatory
        const rentCfgRes = await apiRequest(baseUrl, "GET", "/api/platform/matching/configs/rent", {
          token: TOKEN_SUPER_ADMIN,
        });
        assert.equal(rentCfgRes.status, 200);
        const liftDef = getMatchingAttributeMap("rent").get("rent_attr_lift")!;
        const moved = moveMatchingAttributeToRound("rent", rentCfgRes.json.data.config.attributes, {
          attributeId: "rent_attr_lift",
          targetSectionId: liftDef.sectionId,
          targetRound: 1,
        });
        assert.equal(moved.moved, true);
        const updatedAttrs = toggleEliminatory(moved.rules, "rent_attr_lift", true);

        const putRes = await apiRequest(baseUrl, "PUT", "/api/platform/matching/configs/rent", {
          token: TOKEN_SUPER_ADMIN,
          body: { attributes: updatedAttrs },
        });
        assert.equal(putRes.status, 200);

        // Immediately check workspace/rent: property without lift MUST now be eliminated
        const afterWs = await apiRequest(baseUrl, "GET", "/api/tenant/matching/workspace/rent", {
          token: TOKEN_ALPHA_OWNER,
          tenantHost: ALPHA_HOST,
        });
        assert.equal(afterWs.status, 200);
        const afterEligibleIds = (afterWs.json.data.matches || [])
          .filter((m: any) => m.cerereId === alphaRentCerereId)
          .map((m: any) => m.propertyId);
        assert.ok(afterEligibleIds.includes(alphaRentPropLiftYesId), "Property with lift should remain eligible");
        assert.ok(!afterEligibleIds.includes(alphaRentPropLiftNoId), "Property without lift must be eliminated immediately");

        // Verify diagnostics lists the eliminated property with `rent_attr_lift` in Round 1
        const diagRes = await apiRequest(
          baseUrl,
          "GET",
          `/api/tenant/matching/diagnostics/rent/${alphaRentCerereId}`,
          {
            token: TOKEN_ALPHA_OWNER,
            tenantHost: ALPHA_HOST,
          }
        );
        assert.equal(diagRes.status, 200);
        const eliminatedEntry = (diagRes.json.data.eliminated || []).find(
          (e: any) => e.property?.id === alphaRentPropLiftNoId
        );
        assert.ok(eliminatedEntry, "Eliminated property should appear in diagnostics");
        assert.equal(eliminatedEntry.evaluation.eligible, false);
        assert.equal(eliminatedEntry.evaluation.eliminatedInRound, 1);
        assert.equal(eliminatedEntry.evaluation.overallScore, null);
        assert.ok(
          eliminatedEntry.evaluation.rounds[1].attributeDetails.some(
            (d: any) => d.attributeId === "rent_attr_lift" && d.outcome === "mismatched" && d.isEliminatory
          )
        );

        // Sale config & workspace remain untouched
        const saleCfgAfter = await apiRequest(baseUrl, "GET", "/api/platform/matching/configs/sale", {
          token: TOKEN_SUPER_ADMIN,
        });
        assert.equal(saleCfgAfter.json.data.config.version, saleVersionBefore);

        const saleWs = await apiRequest(baseUrl, "GET", "/api/tenant/matching/workspace/sale", {
          token: TOKEN_ALPHA_OWNER,
          tenantHost: ALPHA_HOST,
        });
        assert.equal(saleWs.status, 200);
        assert.ok(
          (saleWs.json.data.matches || []).some(
            (m: any) => m.cerereId === alphaSaleCerereId && m.propertyId === alphaSalePropId
          )
        );

        // Reset `rent` independently -> both rent properties are eligible again
        const resetRes = await apiRequest(baseUrl, "POST", "/api/platform/matching/configs/rent/reset", {
          token: TOKEN_SUPER_ADMIN,
        });
        assert.equal(resetRes.status, 200);

        const restoredWs = await apiRequest(baseUrl, "GET", "/api/tenant/matching/workspace/rent", {
          token: TOKEN_ALPHA_OWNER,
          tenantHost: ALPHA_HOST,
        });
        const restoredEligibleIds = (restoredWs.json.data.matches || [])
          .filter((m: any) => m.cerereId === alphaRentCerereId)
          .map((m: any) => m.propertyId);
        assert.ok(restoredEligibleIds.includes(alphaRentPropLiftNoId), "Reset should restore lift to preferential");
      }
    );

    // ------------------------------------------------------------------------
    // 8. Workflow decision persistence via HTTP PUT & subsequent workspace read
    // ------------------------------------------------------------------------
    await runCase("HTTP 8: PUT /api/tenant/matching/decisions/rent persists status & note and updates countsByTab", async () => {
      const putDec = await apiRequest(baseUrl, "PUT", "/api/tenant/matching/decisions/rent", {
        token: TOKEN_ALPHA_OWNER,
        tenantHost: ALPHA_HOST,
        body: {
          cerereId: alphaRentCerereId,
          propertyId: alphaRentPropLiftYesId,
          status: "Vizionare",
          note: "Vizionare programată mâine la 14:00",
        },
      });
      assert.equal(putDec.status, 200);
      assert.equal(putDec.json.data.status, "Vizionare");
      assert.equal(putDec.json.data.updatedByUid, "usr_alpha_owner");

      const wsRes = await apiRequest(baseUrl, "GET", "/api/tenant/matching/workspace/rent", {
        token: TOKEN_ALPHA_OWNER,
        tenantHost: ALPHA_HOST,
      });
      assert.equal(wsRes.status, 200);
      const match = (wsRes.json.data.matches || []).find(
        (m: any) => m.cerereId === alphaRentCerereId && m.propertyId === alphaRentPropLiftYesId
      );
      assert.ok(match, "Expected match in workspace");
      assert.equal(match.workflowStatus, "Vizionare");
      assert.equal(match.decisionNote, "Vizionare programată mâine la 14:00");
      assert.ok(wsRes.json.data.countsByTab.Vizionare >= 1);
    });

    // ------------------------------------------------------------------------
    // 9. Exhaustive operator edge cases: tenant_profile_compat, pets, smokers, sale_acquisition
    // ------------------------------------------------------------------------
    await runCase(
      "Engine 9: Operators tenant_profile_compat, tenant_pets_compat, tenant_smokers_compat & sale_acquisition_compat",
      () => {
        const rentCfg = createDefaultMatchingConfigRecord("rent");
        const saleCfg = createDefaultMatchingConfigRecord("sale");

        let strictRentAttrs = toggleEliminatory(rentCfg.attributes, "rent_attr_chirias_categorie", true);
        strictRentAttrs = toggleEliminatory(strictRentAttrs, "rent_attr_chirias_animale", true);
        strictRentAttrs = toggleEliminatory(strictRentAttrs, "rent_attr_chirias_fumatori", true);
        const strictRentCfg = { ...rentCfg, attributes: strictRentAttrs };

        // 9a. Excluded profile overrides accepted profile
        const reqStudent = makeSnapshot("rent", "cerere", "c_student", {
          rent_attr_categorie: "Apartament",
          rent_attr_zone: ["Dorobanti"],
          rent_attr_numar_camere: ["2"],
          rent_attr_pret_maxim: 800,
          rent_attr_chirias_categorie: ["Studenți"],
          rent_attr_chirias_animale: "Câine",
          rent_attr_chirias_fumatori: "Nu",
        });
        const propExcludesStudents = makeSnapshot("rent", "property", "p_no_students", {
          rent_attr_categorie: "Apartament",
          rent_attr_zone: "Dorobanti",
          rent_attr_numar_camere: "2",
          rent_attr_pret_maxim: 750,
          rent_attr_chirias_categorie: { accepted: ["Studenți", "Cuplu"], excluded: ["Studenți"] },
          rent_attr_chirias_animale: "Acceptate",
          rent_attr_chirias_fumatori: "Neacceptați",
        });
        const evalExcluded = evaluateMatchingProperty("rent", strictRentCfg, reqStudent, propExcludesStudents);
        assert.equal(evalExcluded.eligible, false);
        assert.equal(evalExcluded.eliminatedInRound, 3);
        assert.ok(
          evalExcluded.rounds[3].attributeDetails.some(
            (d) => d.attributeId === "rent_attr_chirias_categorie" && d.outcome === "mismatched"
          )
        );

        // 9b. Pets: property forbids pets -> client with dog eliminated; client without pets ("Fără") passes
        const propNoPets = makeSnapshot("rent", "property", "p_no_pets", {
          ...propExcludesStudents.values,
          rent_attr_chirias_categorie: { accepted: ["Studenți"], excluded: [] },
          rent_attr_chirias_animale: "Neacceptate",
        });
        const evalDogRejected = evaluateMatchingProperty("rent", strictRentCfg, reqStudent, propNoPets);
        assert.equal(evalDogRejected.eligible, false);
        assert.ok(
          evalDogRejected.rounds[3].attributeDetails.some(
            (d) => d.attributeId === "rent_attr_chirias_animale" && d.outcome === "mismatched"
          )
        );

        const reqNoPetsNonSmoker = makeSnapshot("rent", "cerere", "c_nopets", {
          ...reqStudent.values,
          rent_attr_chirias_animale: "Fără",
          rent_attr_chirias_fumatori: "Nefumător",
        });
        const evalNoPetsPasses = evaluateMatchingProperty("rent", strictRentCfg, reqNoPetsNonSmoker, propNoPets);
        assert.equal(evalNoPetsPasses.eligible, true);

        // 9c. Smokers: smoker client eliminated when property is "Neacceptați", eligible when "Acceptați"
        const reqSmoker = makeSnapshot("rent", "cerere", "c_smoker", {
          ...reqNoPetsNonSmoker.values,
          rent_attr_chirias_fumatori: "Da",
        });
        const evalSmokerRejected = evaluateMatchingProperty("rent", strictRentCfg, reqSmoker, propNoPets);
        assert.equal(evalSmokerRejected.eligible, false);
        assert.ok(
          evalSmokerRejected.rounds[3].attributeDetails.some(
            (d) => d.attributeId === "rent_attr_chirias_fumatori" && d.outcome === "mismatched"
          )
        );

        const propSmokersOk = makeSnapshot("rent", "property", "p_smokers_ok", {
          ...propNoPets.values,
          rent_attr_chirias_fumatori: "Acceptați",
        });
        const evalSmokerAccepted = evaluateMatchingProperty("rent", strictRentCfg, reqSmoker, propSmokersOk);
        assert.equal(evalSmokerAccepted.eligible, true);

        // 9d. Sale acquisition compatibility: OR intersect + "Orice" wildcard + mismatch
        const strictSaleCfg = {
          ...saleCfg,
          attributes: toggleEliminatory(saleCfg.attributes, "sale_attr_modalitate_achizitie", true),
        };
        const saleReqBase = makeSnapshot("sale", "cerere", "c_sale_acq", {
          sale_attr_categorie: "Apartament",
          sale_attr_zone: ["Titan"],
          sale_attr_numar_camere: ["2"],
          sale_attr_pret_maxim: 120000,
          sale_attr_modalitate_achizitie: ["Credit ipotecar", "Cash"],
        });
        const salePropCashOnly = makeSnapshot("sale", "property", "p_sale_cash", {
          sale_attr_categorie: "Apartament",
          sale_attr_zone: "Titan",
          sale_attr_numar_camere: "2",
          sale_attr_pret_maxim: 115000,
          sale_attr_modalitate_achizitie: ["Cash"],
        });
        assert.equal(
          evaluateMatchingProperty("sale", strictSaleCfg, saleReqBase, salePropCashOnly).eligible,
          true
        );

        const salePropNouaCasa = makeSnapshot("sale", "property", "p_sale_nc", {
          ...salePropCashOnly.values,
          sale_attr_modalitate_achizitie: ["Noua Casă"],
        });
        const evalAcqFail = evaluateMatchingProperty("sale", strictSaleCfg, saleReqBase, salePropNouaCasa);
        assert.equal(evalAcqFail.eligible, false);
        assert.ok(evalAcqFail.eliminatedInRound !== null);
        assert.ok(
          evalAcqFail.rounds[evalAcqFail.eliminatedInRound].attributeDetails.some(
            (d) => d.attributeId === "sale_attr_modalitate_achizitie" && d.outcome === "mismatched"
          )
        );

        const salePropAny = makeSnapshot("sale", "property", "p_sale_any", {
          ...salePropCashOnly.values,
          sale_attr_modalitate_achizitie: ["Orice"],
        });
        assert.equal(
          evaluateMatchingProperty("sale", strictSaleCfg, saleReqBase, salePropAny).eligible,
          true
        );
      }
    );

    // ------------------------------------------------------------------------
    // 10. `eq` / `eq_norm` diacritics/case normalization with ZERO fuzzy matching
    // ------------------------------------------------------------------------
    await runCase("Engine 10: Exact normalized equality normalizes diacritics/case but NEVER fuzzy-matches", () => {
      const rentCfg = createDefaultMatchingConfigRecord("rent");
      const strictCompCfg = {
        ...rentCfg,
        attributes: toggleEliminatory(rentCfg.attributes, "rent_attr_compartimentare", true),
      };

      const reqValues = makeSnapshot("rent", "cerere", "c_norm", {
        rent_attr_categorie: "  APARTAMENT  ",
        rent_attr_zone: ["Piața Victoriei"],
        rent_attr_numar_camere: ["2"],
        rent_attr_pret_maxim: 950,
        rent_attr_compartimentare: "Decomandat",
      });
      const propDiacriticMatch = makeSnapshot("rent", "property", "p_norm_ok", {
        rent_attr_categorie: "apartament",
        rent_attr_zone: "piata victoriei",
        rent_attr_numar_camere: "2",
        rent_attr_pret_maxim: 900,
        rent_attr_compartimentare: "DECOMANDAT",
      });
      assert.equal(
        evaluateMatchingProperty("rent", strictCompCfg, reqValues, propDiacriticMatch).eligible,
        true
      );

      // Substring / fuzzy MUST fail: "Semidecomandat" !== "Decomandat"
      const propFuzzyMismatch = makeSnapshot("rent", "property", "p_norm_fuzzy", {
        ...propDiacriticMatch.values,
        rent_attr_compartimentare: "Semidecomandat",
      });
      const evalFuzzy = evaluateMatchingProperty("rent", strictCompCfg, reqValues, propFuzzyMismatch);
      assert.equal(evalFuzzy.eligible, false);
      assert.ok(
        evalFuzzy.rounds[2].attributeDetails.some(
          (d) => d.attributeId === "rent_attr_compartimentare" && d.outcome === "mismatched"
        )
      );
    });

    // ------------------------------------------------------------------------
    // 11. Round 3 and Round 4 eliminatory promotion stops immediately in that round
    // ------------------------------------------------------------------------
    await runCase("Engine 11: Eliminatory promotion in Round 3 and Round 4 stops immediately with overallScore=null", () => {
      const baseCfg = createDefaultMatchingConfigRecord("rent");

      // Round 3 eliminatory: `rent_attr_lift` (defaultRound 3)
      const r3Cfg = {
        ...baseCfg,
        attributes: toggleEliminatory(baseCfg.attributes, "rent_attr_lift", true),
      };
      const req = makeSnapshot("rent", "cerere", "c_r34", {
        rent_attr_categorie: "Apartament",
        rent_attr_zone: ["Unirii"],
        rent_attr_numar_camere: ["2"],
        rent_attr_pret_maxim: 800,
        rent_attr_lift: true,
        rent_attr_transport_metrou: ["M2 Unirii"],
      });
      const propNoLift = makeSnapshot("rent", "property", "p_r3_fail", {
        rent_attr_categorie: "Apartament",
        rent_attr_zone: "Unirii",
        rent_attr_numar_camere: "2",
        rent_attr_pret_maxim: 750,
        rent_attr_lift: false,
        rent_attr_transport_metrou: ["M1 Dristor"],
      });
      const evalR3 = evaluateMatchingProperty("rent", r3Cfg, req, propNoLift);
      assert.equal(evalR3.eligible, false);
      assert.equal(evalR3.eliminatedInRound, 3);
      assert.equal(evalR3.overallScore, null);
      assert.equal(evalR3.rounds[4].executed, false, "Round 4 must NOT execute after Round 3 elimination");

      // Round 4 eliminatory: `rent_attr_transport_metrou` (defaultRound 4)
      const r4Cfg = {
        ...baseCfg,
        attributes: toggleEliminatory(baseCfg.attributes, "rent_attr_transport_metrou", true),
      };
      const propWithLiftWrongMetro = makeSnapshot("rent", "property", "p_r4_fail", {
        ...propNoLift.values,
        rent_attr_lift: true,
        rent_attr_transport_metrou: ["M1 Dristor"],
      });
      const evalR4 = evaluateMatchingProperty("rent", r4Cfg, req, propWithLiftWrongMetro);
      assert.equal(evalR4.eligible, false);
      assert.equal(evalR4.eliminatedInRound, 4);
      assert.equal(evalR4.overallScore, null);
      assert.equal(evalR4.rounds[4].executed, true);
    });

    // ------------------------------------------------------------------------
    // 12. Media URL sanitization hardening
    // ------------------------------------------------------------------------
    await runCase("Security 12: sanitizeSafeMatchingMediaUrl allows safe URLs and blocks dangerous protocols", () => {
      assert.equal(sanitizeSafeMatchingMediaUrl("https://cdn.brokr.ro/img/1.jpg"), "https://cdn.brokr.ro/img/1.jpg");
      assert.equal(sanitizeSafeMatchingMediaUrl("http://localhost:3000/uploads/a.png"), "http://localhost:3000/uploads/a.png");
      assert.equal(sanitizeSafeMatchingMediaUrl("/api/media/thumb/123"), "/api/media/thumb/123");

      assert.equal(sanitizeSafeMatchingMediaUrl("javascript:alert(1)"), "");
      assert.equal(sanitizeSafeMatchingMediaUrl("JAVASCRIPT:alert(document.cookie)"), "");
      assert.equal(sanitizeSafeMatchingMediaUrl("data:text/html,<script>alert(1)</script>"), "");
      assert.equal(sanitizeSafeMatchingMediaUrl("vbscript:msgbox(1)"), "");
      assert.equal(sanitizeSafeMatchingMediaUrl("//evil.example.com/phish.jpg"), "");
      assert.equal(sanitizeSafeMatchingMediaUrl("   "), "");
      assert.equal(sanitizeSafeMatchingMediaUrl(null), "");
    });

    // ------------------------------------------------------------------------
    // 13. Static audit: zero localStorage / sessionStorage / unsafe DOM injection in Matching code
    // ------------------------------------------------------------------------
    await runCase(
      "Security 13: Static scan confirms zero localStorage/sessionStorage/dangerouslySetInnerHTML across all Matching source files",
      () => {
        const root = process.cwd();
        const matchingFiles = [
          ...collectFilesRecursive(path.join(root, "src/core/matching")),
          ...collectFilesRecursive(path.join(root, "src/ui/molecules/matching")),
          ...collectFilesRecursive(path.join(root, "src/ui/organisms/matching")),
          ...collectFilesRecursive(path.join(root, "server/matching")),
          path.join(root, "server/platform/rtr_platform-matching.ts"),
          path.join(root, "src/services/matchingConfigService.ts"),
          path.join(root, "src/services/matchingWorkspaceService.ts"),
          path.join(root, "src/hooks/useMatchingBuilderState.ts"),
          path.join(root, "src/hooks/useMatchingBuilderDnd.ts"),
          path.join(root, "src/pages/platform/pg_platform-matching.tsx"),
          path.join(root, "src/ui/organisms/workspace/org_workspace-matching-section.tsx"),
        ].filter((f) => fs.existsSync(f));

        assert.ok(matchingFiles.length >= 18, `Expected at least 18 Matching source files, scanned ${matchingFiles.length}`);

        const forbiddenPatterns: Array<{ label: string; regex: RegExp }> = [
          { label: "localStorage", regex: /\blocalStorage\b/ },
          { label: "sessionStorage", regex: /\bsessionStorage\b/ },
          { label: "dangerouslySetInnerHTML", regex: /\bdangerouslySetInnerHTML\b/ },
          { label: ".innerHTML", regex: /\.innerHTML\s*=/ },
        ];

        const violations: string[] = [];
        for (const filePath of matchingFiles) {
          const content = fs.readFileSync(filePath, "utf8");
          const stripped = content
            .replace(/\/\*[\s\S]*?\*\//g, "")
            .replace(/\/\/[^\n]*/g, "");
          for (const pat of forbiddenPatterns) {
            if (pat.regex.test(stripped)) {
              violations.push(`${path.relative(root, filePath)} -> ${pat.label}`);
            }
          }
        }

        assert.deepEqual(
          violations,
          [],
          `Found forbidden browser storage or unsafe HTML sink in Matching files: ${violations.join(", ")}`
        );
      }
    );

    console.log("========================================================================");
    console.log(`🎉 PHASE 7 MATCHING AUDIT PASSED (${passed}/13 checks)`);
    console.log("========================================================================");
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

main().catch((err) => {
  console.error("Phase 7 Matching audit failed:", err);
  process.exit(1);
});
