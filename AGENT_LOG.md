# Autonomous Cleaning Routine Log (`AGENT_LOG.md`)

> Workspace note: This environment does not have a `.git` repository, so phase checkpoints and metrics are recorded incrementally here instead of git branch commits.

## Phase 1: Baseline, Secrets & Dependency Audit — COMPLETED
- **TypeScript Lint (`npm run lint`)**: PASS (`tsc --noEmit`, 0 errors).
- **Build & Bundle Baseline (`dist/assets/`)**: Total `4.9M` (`index-*.js`: 274K, `Home-*.js`: 106K, `leadsService-*.js`: 170K, `PropertyDetailView-*.js`: 115K, `org_property-edit-form-*.js`: 114K).
- **Test Baseline**:
  - 19/24 `package.json` test scripts pass out-of-the-box (`test:security`, `test:platform`, `test:subscription`, `test:phase7`, `test:phase9`, `test:phase10`, `test:phase12`, `test:rules`, `test:rules:isolation`, `test:hub`, `test:phase2`, `test:phase3`, `test:phase4`, `test:phase5`, `test:phase7:portals`, `test:phase8:storia`, `test:phase9:telemetry`, `test:phase10:scale`, `test:observability`).
  - `test:persistence` passes (5/5) when `ALLOW_LOCAL_PERSISTENCE=true` is set.
  - `test:ai` in `package.json` references missing file `tests/security/tst_ai-multi-tenant-isolation.ts`.
  - Remaining failing suites to inspect in Phase 2: `test:phase8`, `test:phase11` (Tests 4A/4B/6), `test:adc` (Test 5&6), `test:phase6`.
  - Additional standalone test suites: 8/10 pass (`tst_canonical-cow-isolation`, `tst_imobiliare-photo-extractor`, `tst_quota-optimizations`, `tst_daily-quota-tracker`, `tst_workload-isolation`, `tst_gallery-edit-public-share`, `tst_public-share-speed-optimizations`, `tst_storia-watermark-regeneration`).
- **Secrets & `.env` Audit**:
  - Zero hardcoded API keys, service account JSONs, or private keys in `src/`, `server/`, `scripts/`, or `tests/` (only 2 synthetic placeholder strings inside `tests/security/`).
  - `.env` is ignored via `.gitignore` and contains only non-secret runtime flags (`USE_GCP_METADATA_AUTH`, `ALLOW_PREVIEW_METADATA_AUTH`).
- **Dependency Audit**:
  - Unused runtime dependency detected: `@react-google-maps/api` (duplicate Google Maps wrapper alongside active `@vis.gl/react-google-maps`).
  - Dev-only tools currently in `dependencies`: `@types/compression`, `esbuild`, `tsx`, `typescript` (kept intact to avoid breaking Cloud Run runtime/build scripts and lockfiles).
  - Transitive `npm audit` critical advisories flagged (3): `cross-spawn` (Windows-only), `proxy-addr` (IPv4-mapped IPv6), `websocket-driver` (legacy transitive dep). Lockfiles and `local-node-domexception` override preserved intact.

## Phase 2: Bug Fixes & Defensive Error Handling — COMPLETED
- **Canonical Description Sync Bug Fixed (`src/core/crm/svc_crm-tenant-store.ts`)**: `syncLeadMirrors` previously updated nested description mirrors without updating top-level `target.description`, causing `normalizeCanonicalLeadForWrite()` to overwrite manual description edits with the stale description. Fixed by syncing `target.description = syncedDesc` and accepting explicit `p.description` patches. Verified via `tests/persistence/tst_edits-persist-and-share-sync.ts` (now 4/4 PASS).
- **Gemini Pipeline Timeouts, Safe Parsing & Area Fallback (`server/svc_gemini.ts`, `server/ai/hdl_extraction-routes.ts`)**:
  - Added bounded `withGeminiTimeout` guards (45s basic, 90s full extract, 30s generate-ai-text) so stalled upstream requests release worker slots and refund reserved tenant AI quota cleanly.
  - Hardened `serverExtractBasicData`, `serverExtractData`, and `handleGenerateAiText` with defensive string coercion and `try/catch` around `JSON.parse`.
  - Added exported deterministic `computeDerivedPropertyAreas` fallback enforcing `construita = utila * 1.2` (Apartament/Casa/Vila) or `* 1.1` (other categories) and `utilaTotala = utila + balcoane + terase` when omitted by AI output.
  - Added `tests/crawler/tst_gemini-area-and-guards.ts` covering all area derivation cases (PASS).
- **Scraper Browser Hardening (`server/utils/utl_imobiliare-photo-extractor.ts`, `server/utils/utl_olx-phone-extractor.ts`)**: Standardized on shared `loadPuppeteer()` loader and added a 15s launch timeout on Imobiliare gallery browser launch while preserving all `try/finally` close guards and OLX click-to-reveal selectors.

---
*Next resume point: Phase 3 — English-Only File, Folder & Code Identifier Consistency*
