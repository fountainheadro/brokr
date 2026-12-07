# Brokr Engineering Bible & Architecture Rule Book

This document is the **mandatory engineering standard** for all future code added to or modified in this repository (by humans or AI). Every new feature, refactor, bug fix, or optimization MUST follow these rules so the codebase never regresses into monoliths, high cloud bills, sluggish UI renders, or multi-tenant data leaks.

---

## 1. Module Size & Decomposition Rules (Zero Monoliths)

| Layer | Soft Target | Hard Ceiling | Action When Exceeded |
| :--- | :--- | :--- | :--- |
| React Atom / Molecule (`src/ui/atoms`, `src/ui/molecules`) | 40–150 lines | **200 lines** | Split into smaller primitives or promote to Organism |
| React Organism / Template (`src/ui/organisms`, `src/ui/templates`) | 150–350 lines | **500 lines** | Extract sub-organisms + move state to a custom `use*.ts` hook |
| React Page (`src/pages/**`) | 150–400 lines | **600 lines** | Page must orchestrate hooks & templates only — zero raw form/table markup |
| Express Entry Point (`server.ts`) | 350–500 lines | **600 lines** | `server.ts` is strictly a **Bootstrap & Security Route Manifest** — all handler bodies live in `server/<domain>/` |
| Backend Router / Handler / Service (`server/**`, `src/core/**`) | 150–450 lines | **700 lines** | Split pure helpers/parsers from Express route handlers and persistence calls |
| Utility / Pure Engine (`src/utils/**`) | 100–350 lines | **500 lines** | Split by domain concern (e.g., parser vs formatter vs validator) |

**Mandatory Naming Conventions:**
- Atoms: `atm_<name>.tsx`
- Molecules: `mol_<name>.tsx`
- Organisms: `org_<name>.tsx`
- Templates: `tpl_<name>.tsx`
- Pages: `pg_<name>.tsx`
- Hooks: `use_<name>.ts` or `use<Name>.ts`
- Backend Routers: `rtr_<domain>.ts`
- Backend Route Handlers: `hdl_<domain>.ts`
- Services / Business Engines: `svc_<domain>.ts`
- Security / Validation Helpers: `sec_<domain>.ts`
- Utilities: `utl_<domain>.ts`

---

## 2. Atomic Design Constitution (Frontend UI Architecture)

### Strict Hierarchy (UI Layer ONLY)
1. **Atoms (`src/ui/atoms/`)**: Stateless, domain-agnostic visual primitives (`AtmButton`, `AtmInputText`, `AtmBadge`, `AtmLoadMoreButton`, `AtmSelect`).
   - **NEVER** import Firestore, `leadsService`, `useTenantContext`, or domain types inside an Atom.
2. **Molecules (`src/ui/molecules/`)**: Small functional groups combining 2–5 atoms (`MolFormField`, `MolPageHeaderBar`, `MolDetailHeaderBar`, `MolSearchField`, `MolConfirmationDialog`).
   - Receive data and callbacks via explicit props; minimal local UI state only (e.g., dropdown open/closed).
3. **Organisms (`src/ui/organisms/<domain>/`)**: Self-contained domain UI blocks (`OrgPropertySurfaceSection`, `OrgLeadQuickCard`, `OrgPortalPublishingPanel`, `OrgDataTable`).
   - May read focused domain hooks, MUST be wrapped in `React.memo` when rendered inside lists, tabs, or multi-section forms.
4. **Templates (`src/ui/templates/`)**: Page skeletons defining layout slots (header, sidebar, content, drawers) without embedding business fetch logic.
5. **Pages (`src/pages/`)**: Route entry points connecting URL params + feature hooks to Templates and lazy-loaded Organisms.

### Anti-Drawback Guardrails (CRITICAL)
- **No Over-Atomizing**: Do NOT create 15-line wrapper files for one-off layout `div`s. Extract an atom/molecule only when it is reused in ≥ 2 places or isolates a clear interactive responsibility.
- **No Deep Prop Drilling (> 2 levels)**: If props pass through more than 2 intermediate layers, use a focused feature hook or lightweight local context instead of threading 20 props.
- **No Giant Barrel Imports (`index.ts`)**: Never re-export heavy organisms, modals, editors, or chart/map components from a mega-barrel file — direct imports preserve Vite tree-shaking and lazy chunk splitting.
- **Single Source of Truth for Forms**: Never duplicate property/criteria fields across detail views, edit forms, and creation modals. Build shared domain section organisms driven by the canonical schema.

---

## 3. React Performance, State Isolation & Bundle Rules

1. **Isolate High-Frequency & Ephemeral State (Zero Top-Level State Dumping)**:
   - Keep filter drawers, per-section filters, sort dropdowns, card/table view toggles, scroll spy indices, and form draft fields (`edited*`) **local inside their owning organism** (`OrgWorkspaceEntityList`, `OrgPropertyEditForm`) — **never** hoist ephemeral UI state into top-level pages (`Home.tsx`, `App.tsx`) where every keystroke or drawer toggle re-renders `Sidebar`, `Header`, and sibling views.
   - Keep top-level pages strictly as **thin orchestrators** wiring domain hooks to memoized organisms.
2. **Reuse `usePaginatedSubscription` for All Bounded Collections**:
   - **FORBIDDEN**: Copy-pasting `liveItems` + `olderItems` + `headCursor` + `extraCursor` + `hasMore` + `isLoadingMore` + dedup `useMemo` across collections.
   - **REQUIRED**: Use `src/hooks/usePaginatedSubscription.ts` (default `9` items + `9` per click) paired with `AtmLoadMoreButton` for every paginated CRM collection (Leads, Cereri, Proprietăți, Contacte, Șabloane, Documente generate, etc.).
   - Always pass `enabled` so secondary collections (Contacts, Contract Templates, Generated Contracts) subscribe lazily only when the active tab, detail view, or modal actually needs them.
3. **Separate Pure Patch Builders & Data Derivations from React Components**:
   - Move optimistic update builders, canonical payload syncers, tab-count aggregators, sorting/grouping, and notification matchers into pure functions under `src/utils/` (e.g. `src/utils/homeWorkspaceUtils.ts`).
   - Keep React hooks (`src/hooks/useHomeWorkspaceData.ts`, `useHomeLeadMutations.ts`, `useHomeNavigation.ts`) focused on lifecycle/effects and side-effect orchestration, never 300-line inline object-mutation lambdas inside JSX or page files.
4. **Isolate Modal & Drawer Hosts (`useHasOpened` + `lazyWithRetry`)**:
   - Every modal, drawer, WYSIWYG editor, PDF viewer, map widget, and secondary tab MUST be loaded via `lazyWithRetry(() => import(...))` inside `<Suspense>`.
   - Gate lazy modals with `useHasOpened(isOpen)` inside a dedicated memoized modal-host organism (`OrgWorkspaceModals`) so modals do not mount on initial boot while still preserving smooth exit animations after first open.
   - Large static datasets (e.g., Bucharest streets/zones in `geoData.ts`, contract templates) MUST be dynamically imported on demand, never bundled into the initial boot chunk.
5. **Memoization & Stable Reference Discipline**:
   - Wrap workspace organisms, list cards, table rows, and reusable molecules in `React.memo` with explicit `displayName`.
   - Pass stable callbacks (`useCallback`) and memoized derived slices (`useMemo` for `.filter()`/`.map()` props like `selectedLeadContacts` or `allProperties`) so `React.memo` boundaries are never defeated by fresh inline arrays/closures on every render.
   - Never run sorting, tokenizing, or regex filtering on every render without `useMemo`.
   - Never declare hooks inside nested callbacks or conditional branches — every hook MUST be a top-level function following React's Rules of Hooks.
6. **Schema-Driven Criteria, Detail Views & Unified Media Organisms (Wave 3 Standard)**:
   - **Single Canonical Config (`src/core/crm/cfg_property-criteria.ts`)**: All property/lead criteria dropdown options, section-title helpers, and `PropertyCriteriaState` types live in ONE canonical config module — never duplicate option lists across creation forms, accordion forms, internal details, and public share views.
   - **Shared Atomic Form & Detail Molecules**: Reuse `src/ui/molecules/common/mol_attribute-row.tsx`, `mol_criteria-form-controls.tsx`, and `mol_detail-section-controls.tsx` across all CRM forms and detail views instead of copy-pasting inline `AttributeRow`, `SectionEditButton`, or field-wrapper definitions inside large components.
   - **Pure Derivation, Completion & Patch Engines (`src/utils/`)**: Separate lead-to-state derivation (`criteriaStateDerivation.ts`, `criteriaEntityResolver.ts`, `criteriaValueParsers.ts`, `propertyPresentationDerivation.ts`), completion math (`criteriaCompletion.ts`), and Firestore/local patch builders (`criteriaLeadPayload.ts`, `criteriaPresentationBuilder.ts`, `criteriaPatchBuilder.ts`, `propertySectionPatchBuilder.ts`) into pure, zero-React TypeScript modules (each strictly ≤ 500 lines).
   - **Thin Orchestrators + Domain Hooks + Memoized Section Organisms**: Multi-section views (`PropertyCriteriaAccordionForm.tsx`, `CriteriaDetailSections.tsx`, `PropertyDetailView.tsx`) MUST remain thin orchestrators (~150–300 lines) composing focused custom hooks (`useCriteriaFormHandlers`, `useCriteriaDetailState`, `usePropertyDetailNavigation`, `usePropertyPhotos`, `usePropertyPresentationSections`) and `React.memo`-wrapped domain organisms (`src/ui/organisms/criteria-form/org_criteria-*`, `src/ui/organisms/criteria-detail/org_detail-*`, `src/ui/organisms/property-detail/org_property-*`), each strictly ≤ 500 lines.
   - **Unified Photo Gallery & Lightbox (`org_property-photo-gallery.tsx` & `org_property-photo-lightbox.tsx`)**: Never maintain duplicate gallery carousels, drag-and-drop uploaders, or lightbox modals across internal and public views. Use a single unified photo gallery organism with explicit modes (`mode="internal"` for editable CRM carousel + watermark/enhancement actions; `mode="public"` for `ProtectedPublicImage` hero collage + Title/Price/ID header) and a single unified lightbox organism.
   - **Strict Public-Share Privacy & Zero Dead Branches**: Keep public read-only presentation isolated in `OrgPropertyPublicSections` (strictly excluding owner details, tenant/buyer profiles, legal docs, and private notes). Never leave unreachable/dead conditional branches (e.g. `{!isPublicShared && ...}` inside an `isPublicShared` branch) in JSX.
7. **Lazy-Loaded Edit Forms, WYSIWYG/PDF Subsystems, Static Dictionary Splitting & Header Isolation (Wave 4 Standard)**:
   - **Never Eagerly Import Heavy Edit Forms or Secondary Tabs into Shell Chunks**: Edit forms (`OrgPropertyEditForm`), secondary workspace tabs (`OrgWorkspaceContractsSection`), WYSIWYG editors (`ContractWysiwygEditor`), and PDF viewers (`ContractPdfPreview`) MUST be loaded via `lazyWithRetry(() => import(...))` inside `<Suspense>` so the initial `Home-*.js` and admin page chunks stay lean.
   - **Split Static Datasets into Lightweight Index vs. Heavy Payload Chunks**: Never co-locate lightweight lookup lists (`ALL_COUNTRIES_RO`, `ROMANIAN_COUNTIES`, `ROMANIAN_CITIES`, `detectSelectedCity` in `src/data/geoRegions.ts`) with massive transit/surroundings dictionaries (`src/data/geoCityProfiles.ts`). Map heavy static dictionaries to dedicated cacheable Vite chunks (`manualChunks` -> `data-geo`) and require lightweight callers to import directly from the index module (`geoRegions.ts`).
   - **Isolate Global Shell Search State (`OrgHeaderGlobalSearch` + `useHeaderGlobalSearch`)**: Global navigation bars (`Header.tsx`) MUST delegate search input state, debounce timers, recent-search storage, and categorized results dropdowns (`OrgHeaderSearchDropdown` + `MolSearchResultSection`/`MolSearchResultRow`) to a render-isolated organism so keystrokes never re-render the header chrome, notifications, user profile controls, or overlay hosts. Never import unused service values in shell components.
   - **Decompose Legacy Multi-Section Forms (`src/ui/organisms/property-form/org_pf-*`)**: Every property form section (`DetaliiGeneraleSection`, `CaracteristiciSection`, `UtilitatiSection`, `PretSection`, `DescriereSection`, `ImaginiSection`) and Google Maps controller (`OrgPfMapController`) lives in its own `React.memo`-wrapped organism (≤ 500 lines), backed by pure helper/derivation engines (`propertyFormHelpers.ts`, `propertyPromoRules.ts`, `propertyPromoDerivation.ts`) and shared molecules (`MolEditableTextArea`). Parent forms (`OrgPropertyEditForm`) import section organisms directly without going through a mega-barrel.
8. **Forbidden Frontend Anti-Patterns (Fail Review Immediately)**:
   - Inline component definitions (e.g. `BasicInfoSection`, `SectionCard`, `InfoRow`, `AttributeRow`, `SectionEditButton`, `ExtractionViewer`) appended inside a Page or View file instead of extracted to `src/ui/molecules/` or `src/ui/organisms/`.
   - Duplicate fallback/formatting blocks, photo galleries, or option arrays copy-pasted across sibling views.
   - Unreachable/dead JSX branches left behind after layout refactors.
   - Putting raw `<button>` load-more controls when `AtmLoadMoreButton` already exists.
   - Hoisting form-input `useState` or global search `useState` into a parent page/shell when only an isolated organism uses those fields.
   - Importing heavy static dictionaries (`geoCityProfiles.ts` / full `geoData.ts`) in forms or public pages that only need country/county/city lists.
   - Eagerly importing edit forms, WYSIWYG editors, PDF renderers, or map SDKs into initial route chunks.
   - Exceeding the 200-line molecule ceiling or 500-line organism/utility ceiling without splitting into cohesive sub-modules.


---

## 4. Backend Architecture, RAM & Cold-Start Rules

1. **`server.ts` Is a Security Route Manifest Only**:
   - `server.ts` configures Express middleware (`trust proxy`, Helmet/headers, bounded JSON body limits, observability, rate limiters), declares explicit route bindings with security middleware (`...requireTenantContext`, `mwAuthentication`, `mwPlatformAuthorization`, `requireQuota`, `requireWorkerOidc`), mounts domain routers, wires health probes & graceful SIGTERM shutdown, and mounts Vite/static serving.
   - Zero multi-hundred-line inline route callbacks, HTML renderers, or scraper loops inside `server.ts`.
2. **Lazy-Load All Heavy Native & SDK Dependencies (`server/utils/utl_lazy-native.ts`)**:
   - **FORBIDDEN** at top-level module scope in any eagerly loaded server file:
     - `import sharp from "sharp"`
     - `import { ... } from "jimp"` / `@jimp/wasm-webp`
     - `import puppeteer from "puppeteer"`
     - `import { PDFDocument } from "pdf-lib"` / `@pdf-lib/fontkit`
     - `import mammoth from "mammoth"`
   - **REQUIRED**: Load via `loadSharp()`, `loadJimp()`, `loadPdfLib()`, `loadMammoth()`, `loadPuppeteer()` inside the async function that actually needs them. This keeps baseline Cloud Run RAM low and cuts cold starts.
   - Use `import type { ... }` for TypeScript types so zero runtime bytes are loaded at startup.
3. **Bounded Payloads & Concurrency**:
   - Keep global JSON body limit at `2mb`; scope `50mb` strictly to explicit upload/storage routes.
   - Always bound concurrency on batch image/crawl/AI loops (never unbounded `Promise.all` on 50 external URLs).
   - Never run unconditional background polling loops on short intervals when idle; gate background timers by active work or push triggers.

---

## 5. Database, Firestore Quota & Pagination Rules (Bill Control)

1. **Zero Unbounded Collection Scans**:
   - Every list view (Proprietăți, Lead-uri, Cereri, Contacte, Documente Generate, Șabloane, Piața Imobiliară, Notificări) MUST use **cursor-based pagination** with a bounded page size (**default 9 items per page** + "Încarcă mai multe" via `AtmLoadMoreButton`).
   - Calendar views MUST query strictly the visible date window (daily / weekly / monthly) for the selected agent(s).
2. **Read Slim Summaries for Lists, Hydrate Canonical Docs on Demand**:
   - List screens and search MUST read `leads_summary` / `platform_shared_leads_summary` (capped ≤ 2.5 KB/doc) rather than full canonical documents with 30+ images and long descriptions.
   - Full document hydration happens lazily ONLY when a user opens a Detail View, Quick View, Edit Form, or Share action.
3. **Indexed Lookups Over Full Scans**:
   - URL deduplication MUST query indexed `normalizedSourceUrl` first.
   - Global search MUST query indexed tokens/prefix fields and respect bounded limits — never download the entire collection to filter in the browser.
4. **Prevent Duplicate Crawls & AI Extractions**:
   - Before crawling or calling Gemini on any URL, always check in strict order:
     1. **Agency Pool** (if found, redirect agent to existing agency record).
     2. **Global Pool** (if found, import 1:1 into agency ONLY if it matches the agency's configured pool filters; otherwise refuse with a clear explanation).
     3. Only crawl & extract fresh URLs not present in either pool.

---

## 6. Canonical Schema, Copy-on-Write & Strict Multi-Tenant Isolation Rules

1. **One Canonical Schema (`svc_canonical-lead.ts`)**:
   - Every write to a lead, cerere, or property MUST pass through `normalizeCanonicalLeadForWrite` so `title`, `description`, `price`, `zone`, `criteriiFormular`, and `normalizedSourceUrl` remain single-source-of-truth with zero 3-way drift.
   - Every read hydrates compatibility mirrors deterministically via `hydrateCanonicalLead`.
2. **Copy-on-Write (Fork-on-Edit) for Global Pool Imports**:
   - Importing a Global Pool listing into an agency creates a lightweight **1:1 pointer** (`origin: "global_pool_import"`, `isDetached: false`, zero duplicated `images[]` or raw extraction blobs).
   - The moment an agent edits ≥ 1 field, modifies media, adds private notes/CRM links, or moves the stage past `Disponibile`, the record automatically materializes into a standalone **detached agency copy** (`isDetached: true`) inside `tenants/{tenantId}/leads/{id}` only.
   - Editing or deleting an agency copy MUST NEVER mutate `platform_shared_leads`, shared media, or any other agency's copy.
3. **Strict Private Agency Isolation**:
   - Brand-new URL imports (`origin: "agency_url_import"`), manual entries (`origin: "agency_manual"`), and lead conversions (`origin: "lead_conversion"`) live **exclusively** inside `tenants/{tenantId}/leads/{id}` (`isSharedLead: false`, `isDetached: true`) and are NEVER written to the Global Pool.
   - Global Pool removals use soft-archiving (`globalStatus: "archived"`) so unedited agency pointers never lose photos/specs; agency removals of global-origin items keep a local tombstone (`status: "Sterse"`) so auto-import never re-imports them.

---

## 7. Media & Image Pipeline Rules

- **Resolution Cap**: Resize and store processed property photos to a maximum of **1600px on the longest side** (WebP optimized) — never store raw 12MP–48MP originals.
- **Tenant Storage Isolation**: Agency-uploaded photos MUST live under `tenants/{tenantId}/...`. Removing a photo from an agency listing may only delete tenant-private storage objects (`isTenantPrivateMediaUrl`), NEVER shared/external media.
- **Magic-Byte Validation**: Always validate uploaded/proxied image buffers by magic bytes (`detectImageMagicBytes`), never trust file extensions or `Content-Type` headers alone.

---

## 8. Security-by-Default Rules (Every Endpoint & Query)

1. **Server-Side Auth & Tenant Context**: Every `/api/*` mutation or tenant read MUST enforce `...requireTenantContext` (or `mwAuthentication` + `mwPlatformAuthorization` for platform-admin endpoints). Never trust `tenantId` from request bodies.
2. **SSRF Protection**: Every outbound fetch of a user-supplied URL MUST go through `validateSafeExternalUrl` / `safeFetchExternal` (blocking loopback, private RFC1918 ranges, and cloud metadata IPs).
3. **Secret Hygiene**: Keep all private API keys and secrets in server-side `process.env` only; never expose private credentials in `VITE_*` variables or client bundles.
4. **Firestore Rules Discipline**: Every new collection or schema field MUST be declared in `firebase-blueprint.json`, validated in `firestore.rules`, tested with `npm run test:rules`, and deployed via `deploy_firebase`.

---

## 9. Mandatory Pre-Merge Checklist (Every Feature / Fix)

Before finishing any code change:
- [ ] **Domain rules preserved** (`AGENTS.md` Romanian listing templates, dropdown values, `1.2x`/`1.1x` surface math, permanent IDs `#RP`/`#SP`/`#RL`/`#SL`/`#RR`/`#SR`).
- [ ] **File sizes respected** (no new logic dumped into monoliths; `server.ts` stays a clean route manifest).
- [ ] **Heavy dependencies lazy-loaded** (no eager top-level `sharp`, `jimp`, `pdf-lib`, `mammoth`, `puppeteer`, edit forms, WYSIWYG/PDF viewers, or heavy static dictionaries).
- [ ] **Bundle budget checked** (inspect `ls -lhS dist/assets/ | head -n 15` after build to confirm no accidental bloat in `index-*.js` or `Home-*.js`).
- [ ] **Multi-tenant isolation verified** (tenant scoping, no cross-agency leaks, Copy-on-Write preserved).
- [ ] **Bounded reads** (no full collection scans; pagination/load-more respected).
- [ ] **Version counter updated** (`version.json` incremented once per user turn per `AGENTS.md`).
- [ ] **Verification green** (`tsc --noEmit`, `npm run build`, and relevant automated tests pass with 0 errors).
