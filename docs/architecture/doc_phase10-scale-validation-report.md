# BROKR Phase 10 — Scale Validation, Chaos Engineering & Stage B/C Go/No-Go Report

**Date:** 2026-11-28  
**Status:** Phase 10 Complete (All Stage B/C opt-in modules & scale/chaos harnesses verified; all paid Stage B/C flags remain `false` by default)

---

## 1. Phase 0 vs. Post-Stage-A Baseline Comparison

| Operational Dimension | Phase 0 Baseline | Post-Stage-A Verified Architecture | Impact |
| :--- | :--- | :--- | :--- |
| **Client Firestore Listeners** | 11–12 overlapping listeners / tab, memory-only cache | 1 shared ref-counted listener per active slice + IndexedDB multi-tab persistence (`svc_client-data-hub.ts`) | ~75%–90% fewer redundant subscriptions per browser tab |
| **List Payload Size (50 leads)** | ~750 KB – 2.5 MB (full `Lead` docs) | ≤ 100 KB (`LeadSummary` ≤ 2 KB via atomic `:commit` dual-write) | 90%–95% bandwidth reduction & 2×–4× fewer Enterprise RUs |
| **Firestore Security Rule Lookups** | 3 lookups/op (`exists` + `get` tenant + `get` user) | 2 lookups/op + `authVersion` revocation check + OIDC worker auth | 33% lower rules overhead + fail-closed tenant/user revocation |
| **Media & OG Persistence** | Local `./public/uploads` + RAM Jimp Maps | Persistent GCS content-hashed originals + `w=400`/`w=1200` WebP + OG JPEG | 0 local disk writes, 0 repeated transforms after cold restarts |
| **Background Scheduling** | Browser & server `setInterval` loops | Cloud Scheduler (3 free jobs) + OIDC workers + fenced Firestore leases + Outbox | Zero duplicate push notifications or imports across replicas |
| **Monthly Stage A Fixed Infra** | Premature Redis/CDN/multi-service draft: ~$110+/mo | Single Cloud Run (`min=0`) + GCS + Free Scheduler/Tasks: ~$12–$40/mo | Saves ~$75–$100/mo during 1–2 agency pilot |

---

## 2. Stage B / Stage C Go/No-Go Decision Matrix (Current Pilot Baseline)

Live evaluation is exposed to Super Admins at `GET /api/platform/scale/readiness` (`src/core/scale/svc_stage-evolution-gates.ts`) and backed by opt-in Terraform module `infra/terraform/stage-b-optional/`.

| Component | Target Stage | Terraform Opt-In Flag | Objective Trigger Threshold | Pilot Decision |
| :--- | :---: | :--- | :--- | :---: |
| **Dedicated Scrape Worker** | Stage B | `enable_scrape_worker = false` | API p95 degrades ≥ 2× during scrapes OR > 1 OOM/wk OR ≥ 100 scrapes/day | **DEFER** |
| **Dedicated AI & Media Workers** | Stage B | `enable_ai_worker = false`, `enable_media_worker = false` | > 2,000 transforms/day or > 1,000 AI jobs/day with queue wait > 30s | **DEFER** |
| **Memorystore Redis (Basic 1 GB)** | Stage B | `enable_redis = false` | ≥ 3 sustained replicas AND (metadata read spend > $40/mo OR multi-instance rate-limit drift) | **DEFER** |
| **Cloud CDN + Backend Bucket** | Stage B | `enable_cdn = false` | Public egress > 200 GiB/mo OR > 50,000 share/OG views/mo | **DEFER** |
| **BigQuery Billing Export** | Stage B | `enable_bigquery_billing_export = false` | Monthly cloud spend > $250/mo OR > 10 agencies | **DEFER** |
| **Memorystore Redis HA** | Stage C | `redis_tier = "STANDARD_HA"` | ≥ 20 active agencies OR contracted ≥ 99.9% HA SLA | **DEFER** |
| **Dedicated Search Engine** | Stage C | *(Outbox consumer)* | Largest agency ≥ 5,000 active records OR search p95 > 300ms | **DEFER** |
| **Multi-Region Deployment** | Stage C | *(Non-EU expansion)* | Active non-EU agencies experiencing RTT > 300ms | **DEFER** |

---

## 3. Verified Chaos Engineering Contracts (`src/core/scale/svc_redis-resilience.ts`)

1. **Cache (Fail-Open + Singleflight)**: Redis outage trips the circuit breaker and collapses concurrent cache misses into a single origin load backed by bounded local fallback.
2. **Rate Limiter (Fail-Safe)**: Redis outage transparently falls back to a conservative local sliding-window cap (`X-RateLimit-Backend: local_fallback`) and continues enforcing HTTP `429`.
3. **Auth / Revocation (Fail-Closed)**: Redis outage fails over directly to live Firestore version checks; if live Firestore is also unreachable, authorization throws HTTP `503` (`AUTH_STORE_UNAVAILABLE`) — never silently granting access.
4. **Locks & Idempotency (Single Authoritative Owner)**: Firestore transactional leases (`FirestoreLeaseService`) with monotonic fencing tokens remain the sole lock authority, preventing split-brain across replicas.

---

## 4. Load, Multi-Tab & Chaos Execution Commands

- **Scale, Chaos & Terraform Guardrail Suite**: `npm run test:phase10:scale`
- **k6 Multi-Agency Load Test (Staging)**: `BASE_URL=https://staging.highline.ro BEARER_TOKEN=<token> k6 run tests/load/k6_api-and-concurrency.js`
- **Multi-Tab Browser Scale & Session Purge Spec**: `BASE_URL=http://127.0.0.1:3000 npx tsx tests/e2e/pw_multi-tab-scale.spec.ts`
- **Progressive Stage B Canary Rollout**: Flip only the triggered Terraform flag in `infra/terraform/stage-b-optional/` with `stage_b_canary_percent` (`10 -> 50 -> 100`); rollback instantly by resetting the flag to `false` or routing traffic back via `rollback_command_template`.
