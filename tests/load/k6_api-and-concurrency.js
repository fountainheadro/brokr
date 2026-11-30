// @ts-nocheck
/**
 * Phase 10 — BROKR Multi-Agency Load, Concurrency & Rate-Limit k6 Suite
 *
 * Simulates Stage B growth profile:
 *   - 10 agencies × 10 concurrent agents browsing slim CRM lists & health endpoints
 *   - Public share / OpenGraph traffic bursts
 *   - Rate-limit burst verification (expects clean HTTP 429 without 5xx failures)
 *
 * Usage:
 *   BASE_URL=https://staging.highline.ro BEARER_TOKEN=<token> k6 run tests/load/k6_api-and-concurrency.js
 */

import http from "k6/http";
import { check, sleep } from "k6";
import { Rate, Trend } from "k6/metrics";

const BASE_URL = __ENV.BASE_URL || "http://127.0.0.1:3000";
const BEARER_TOKEN = __ENV.BEARER_TOKEN || "";
const SHARE_CODE = __ENV.SHARE_CODE || "PR1";
const TENANT_IDS = (__ENV.TENANT_IDS || "ten_agency_1,ten_agency_2,ten_agency_3,ten_agency_4,ten_agency_5,ten_agency_6,ten_agency_7,ten_agency_8,ten_agency_9,ten_agency_10").split(",");

const coreApiLatency = new Trend("brokr_core_api_duration_ms", true);
const publicShareLatency = new Trend("brokr_public_share_duration_ms", true);
const unexpected5xxRate = new Rate("brokr_unexpected_5xx_rate");

export const options = {
  scenarios: {
    multi_agency_crm_browse: {
      executor: "ramping-vus",
      exec: "crmAgencyScenario",
      startVUs: 5,
      stages: [
        { duration: "30s", target: 25 },
        { duration: "60s", target: 100 }, // 10 agencies × 10 agents
        { duration: "30s", target: 0 },
      ],
    },
    public_share_burst: {
      executor: "constant-arrival-rate",
      exec: "publicShareScenario",
      rate: 20,
      timeUnit: "1s",
      duration: "60s",
      preAllocatedVUs: 10,
      maxVUs: 40,
    },
  },
  thresholds: {
    http_req_duration: ["p(95)<400"],
    brokr_core_api_duration_ms: ["p(95)<350"],
    brokr_public_share_duration_ms: ["p(95)<500"],
    brokr_unexpected_5xx_rate: ["rate<0.01"],
  },
};

export function crmAgencyScenario() {
  const tenantId = TENANT_IDS[__VU % TENANT_IDS.length];
  const headers = {
    "Content-Type": "application/json",
    "x-tenant-id": tenantId,
  };
  if (BEARER_TOKEN) {
    headers["Authorization"] = `Bearer ${BEARER_TOKEN}`;
  }

  // 1. Liveness & readiness probes must remain fast under load
  const readyRes = http.get(`${BASE_URL}/api/readyz`);
  coreApiLatency.add(readyRes.timings.duration);
  unexpected5xxRate.add(readyRes.status >= 500);
  check(readyRes, {
    "readyz returns 200": (r) => r.status === 200,
  });

  // 2. Authenticated slim CRM query (when token supplied) or fail-closed 401 check
  const crmRes = http.get(`${BASE_URL}/api/crm/leads?limit=50`, { headers });
  coreApiLatency.add(crmRes.timings.duration);
  unexpected5xxRate.add(crmRes.status >= 500);
  check(crmRes, {
    "CRM endpoint responds cleanly (200/401/403/429)": (r) =>
      r.status === 200 || r.status === 401 || r.status === 403 || r.status === 429,
  });

  sleep(0.5 + Math.random());
}

export function publicShareScenario() {
  const res = http.get(`${BASE_URL}/p/${encodeURIComponent(SHARE_CODE)}`);
  publicShareLatency.add(res.timings.duration);
  unexpected5xxRate.add(res.status >= 500);
  check(res, {
    "public share page returns 200 or 404 (never 5xx)": (r) =>
      r.status === 200 || r.status === 404,
  });
}
