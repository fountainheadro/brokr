/**
 * Canonical Schema + Copy-on-Write (Fork-on-Edit) + Multi-Tenant Isolation Verification Suite.
 * Covers both Închiriere and Vânzare across Proprietăți, Lead-uri, Cereri, Global Pool & Agency Pools.
 */

import fs from "fs";
import os from "os";
import path from "path";
import assert from "node:assert/strict";

const runStamp = `${process.pid}-${Date.now()}`;
const testTempDir = fs.mkdtempSync(path.join(os.tmpdir(), `brokr-canonical-cow-${runStamp}-`));
process.env.NODE_ENV = "test";
process.env.PERSISTENT_STORE_PATH = path.join(testTempDir, "local-store.json");

import {
  CANONICAL_SCHEMA_VERSION,
  buildAgencyPointerFromGlobalLead,
  hydrateCanonicalLead,
  isSharedOrExternalMediaUrl,
  isTenantPrivateMediaUrl,
  isUneditedGlobalPointer,
  materializeDetachedAgencyCopy,
  normalizeCanonicalLeadForWrite,
  normalizeCanonicalSourceUrl,
  sanitizeGlobalPoolRecord,
  shouldDetachAgencyRecord,
} from "../../src/core/crm/svc_canonical-lead";
import { CrmTenantStoreService } from "../../src/core/crm/svc_crm-tenant-store";
import { SharedLeadStoreService } from "../../src/core/crm/svc_shared-leads-store";
import {
  MAX_SUMMARY_BYTES,
  estimateUtf8Bytes,
  needsCanonicalHydration,
  projectLeadToSummary,
} from "../../src/core/crm/svc_lead-projection";

let passed = 0;
let failed = 0;

async function runTest(name: string, fn: () => Promise<void> | void) {
  try {
    await fn();
    console.log(`✅ [PASS] ${name}`);
    passed++;
  } catch (err: any) {
    console.error(`❌ [FAIL] ${name} -> ${err?.message || err}`);
    failed++;
  }
}

function makeGlobalProperty(overrides: Record<string, any> = {}): Record<string, any> {
  return {
    id: overrides.id || "shared_global_1",
    url: overrides.url || "https://www.olx.ro/d/oferta/apartament-2-camere-aviatiei-IDxyz123.html?utm_source=test#top",
    title: overrides.title || "Apartament 2 camere | Aviatiei | Metrou Aurel Vlaicu",
    description:
      overrides.description ||
      "📌 ID \n🏡 Apartament 2 camere | Aviatiei | Metrou Aurel Vlaicu\n\n62 mp utili, balcon 8 mp, centrală proprie.",
    zone: overrides.zone || "Aviației",
    city: "București",
    price: overrides.price || "650 €",
    transactionType: overrides.transactionType || "Închiriere",
    categoria: overrides.categoria || "Apartamente",
    rooms: "2 camere",
    usefulArea: "62",
    compartimentare: "Decomandat",
    floor: "4",
    ownerName: "Ion Popescu",
    ownerPhone: "0722000111",
    leadType: "Proprietar",
    images: [
      "https://cdn.example.com/global/1600px-living-1.jpg",
      "https://cdn.example.com/global/1600px-kitchen-2.jpg",
      "https://cdn.example.com/global/1600px-bath-3.jpg",
    ],
    coverImage: "https://cdn.example.com/global/1600px-living-1.jpg",
    extractedData: {
      originalTitle: overrides.title || "Apartament 2 camere | Aviatiei | Metrou Aurel Vlaicu",
      originalDescription:
        overrides.description ||
        "📌 ID \n🏡 Apartament 2 camere | Aviatiei | Metrou Aurel Vlaicu\n\n62 mp utili, balcon 8 mp, centrală proprie.",
      markdownMarketing:
        overrides.description ||
        "📌 ID \n🏡 Apartament 2 camere | Aviatiei | Metrou Aurel Vlaicu\n\n62 mp utili, balcon 8 mp, centrală proprie.",
      crmData: {
        detaliiGenerale: {
          tranzactie: overrides.transactionType || "Închiriere",
          categoria: overrides.categoria || "Apartamente",
          localizare: { oras: "București", zona: overrides.zone || "Aviației" },
        },
        caracteristici: {
          detalii: { camere: "2 camere", compartimentare: "Decomandat", etaj: "4" },
          suprafete: { suprafataUtila: "62", suprafataConstruita: "74.4" },
          alteDetalii: { stadiuConstructie: "Finalizata", tipImobil: "Bloc" },
        },
        descriere: {
          titlu: overrides.title || "Apartament 2 camere | Aviatiei | Metrou Aurel Vlaicu",
          continut:
            overrides.description ||
            "📌 ID \n🏡 Apartament 2 camere | Aviatiei | Metrou Aurel Vlaicu\n\n62 mp utili, balcon 8 mp, centrală proprie.",
        },
        pret: { detalii: { pret: overrides.price || "650 €" } },
      },
      presentationSections: {
        introducere: {
          titlu: overrides.title || "Apartament 2 camere | Aviatiei | Metrou Aurel Vlaicu",
          summary:
            overrides.description ||
            "📌 ID \n🏡 Apartament 2 camere | Aviatiei | Metrou Aurel Vlaicu\n\n62 mp utili, balcon 8 mp, centrală proprie.",
        },
        pret_conditii: { garanție: "1 lună" },
      },
    },
    criteriiFormular: {
      propertyTitle: overrides.title || "Apartament 2 camere | Aviatiei | Metrou Aurel Vlaicu",
      camere: "2 camere",
      suprafataUtila: "62",
    },
    ...overrides,
  };
}

async function main() {
  await runTest("1. Canonical write normalization eliminates 3-way drift & duplicate text mirrors while preserving custom sections", () => {
    const raw = makeGlobalProperty({
      tenantId: "ten_alpha",
      isSharedLead: false,
      title: "Apartament 2 camere | Aviatiei | Renovare 2026",
      description: "📌 ID #RP101\n🏡 Apartament 2 camere | Aviatiei | Renovare 2026\n\nDescriere unică canonică.",
      price: "720 €",
    });
    // Inject conflicting nested copy of criteriiFormular to ensure top-level wins & nested duplicate is stripped
    raw.extractedData.crmData.criteriiFormular = { camere: "1 camera", legacyFlag: true };
    raw.criteriiFormular = { camere: "2 camere", suprafataUtila: "62" };

    const normalized = normalizeCanonicalLeadForWrite(raw, { isGlobalPool: false });
    assert.equal(normalized.canonicalVersion, CANONICAL_SCHEMA_VERSION);
    assert.equal(normalized.title, "Apartament 2 camere | Aviatiei | Renovare 2026");
    assert.equal(normalized.description, "📌 ID #RP101\n🏡 Apartament 2 camere | Aviatiei | Renovare 2026\n\nDescriere unică canonică.");
    assert.equal(normalized.extractedData.crmData.descriere.titlu, normalized.title);
    assert.equal(normalized.extractedData.crmData.descriere.continut, normalized.description);
    assert.equal(normalized.extractedData.crmData.pret.detalii.pret, "720 €");
    assert.equal(normalized.extractedData.crmData.criteriiFormular, undefined, "Nested duplicate criteriiFormular must be stripped");
    assert.equal(normalized.criteriiFormular.camere, "2 camere");
    assert.equal(normalized.criteriiFormular.legacyFlag, true, "Missing fields from nested criteriiFormular must be preserved");
    assert.equal(normalized.extractedData.presentationSections.pret_conditii["garanție"], "1 lună", "Custom sections must survive");
    assert.equal(normalized.normalizedSourceUrl, "https://olx.ro/d/oferta/apartament-2-camere-aviatiei-idxyz123.html");

    // Read-time hydration synchronously restores legacy UI compatibility mirrors from single canonical source
    const hydrated = hydrateCanonicalLead(normalized);
    assert.equal(hydrated.extractedData.originalTitle, normalized.title);
    assert.equal(hydrated.extractedData.markdownMarketing, normalized.description);
    assert.equal(hydrated.extractedData.crmData.criteriiFormular.camere, "2 camere");
    assert.equal(hydrated.extractedData.presentationSections.introducere.titlu, normalized.title);
  });

  await runTest("2. Global Pool sanitization strips agency-private fields & #RP/#SP codes and stamps globalStatus=active", async () => {
    const pollutedGlobal = makeGlobalProperty({
      id: "shared_clean_1",
      tenantId: "ten_leaked_agency",
      propertyId: "#RP99999",
      notes: "NOTĂ PRIVATĂ AGENȚIE",
      memoPrivat: "Secret",
      notePrivate: "Interfon 9999",
      contactId: "cnt_123",
      agentUid: "usr_secret",
      isDetached: true,
    });

    const sanitized = sanitizeGlobalPoolRecord(pollutedGlobal);
    assert.equal(sanitized.isSharedLead, true);
    assert.equal(sanitized.globalStatus, "active");
    assert.equal(sanitized.tenantId, undefined);
    assert.equal(sanitized.propertyId, undefined, "Agency #RP/#SP ID must never enter Global Pool");
    assert.equal(sanitized.notes, "");
    assert.equal(sanitized.memoPrivat, undefined);
    assert.equal(sanitized.notePrivate, undefined);
    assert.equal(sanitized.contactId, undefined);
    assert.equal(sanitized.agentUid, undefined);
    assert.equal(sanitized.isDetached, undefined);
    assert.ok(sanitized.normalizedSourceUrl);

    const { canonical: saved } = await SharedLeadStoreService.upsertSharedLead(pollutedGlobal);
    assert.equal(saved.isSharedLead, true);
    assert.equal(saved.globalStatus, "active");
    assert.equal(saved.tenantId, undefined);
    assert.equal(saved.propertyId, undefined);
  });

  await runTest("3. 1:1 Global Pool -> Agency import creates lightweight pointer & survives Super Admin soft-archive (Închiriere & Vânzare)", async () => {
    const { canonical: rentalGlobal } = await SharedLeadStoreService.upsertSharedLead(
      makeGlobalProperty({
        id: "shared_rental_1",
        transactionType: "Închiriere",
        price: "650 €",
        url: "https://www.olx.ro/d/oferta/inchiriere-2-cam-aviatiei-IDrent1.html",
      })
    );
    const { canonical: saleGlobal } = await SharedLeadStoreService.upsertSharedLead(
      makeGlobalProperty({
        id: "shared_sale_1",
        transactionType: "Vânzare",
        price: "195.000 €",
        title: "Apartament 3 camere | Floreasca | Parc Verdi",
        url: "https://www.olx.ro/d/oferta/vanzare-3-cam-floreasca-IDsale1.html",
      })
    );

    const rentalPointer = buildAgencyPointerFromGlobalLead({
      globalLead: rentalGlobal,
      propertyId: "#RP1001",
      formattedTitle: rentalGlobal.title,
      formattedDescription: "📌 ID #RP1001\n🏡 " + rentalGlobal.title,
      transactionType: "Închiriere",
      agent: "Alex Agent",
      author: "Admin A",
      createdByName: "Admin A",
      createdByEmail: "admin@agency-a.ro",
    });
    const salePointer = buildAgencyPointerFromGlobalLead({
      globalLead: saleGlobal,
      propertyId: "#SP2001",
      formattedTitle: saleGlobal.title,
      formattedDescription: "📌 ID #SP2001\n🏡 " + saleGlobal.title,
      transactionType: "Vânzare",
      agent: "Alex Agent",
      author: "Admin A",
      createdByName: "Admin A",
      createdByEmail: "admin@agency-a.ro",
    });

    assert.equal(isUneditedGlobalPointer(rentalPointer), true);
    assert.equal(isUneditedGlobalPointer(salePointer), true);
    assert.equal(rentalPointer.images, undefined, "Pointer MUST NOT duplicate global images[] array");
    assert.equal(salePointer.images, undefined, "Pointer MUST NOT duplicate global images[] array");
    assert.equal(rentalPointer.extractedData?.isGlobalPointer, true);
    assert.equal(needsCanonicalHydration(rentalPointer), true, "Unedited pointer must request lazy hydration");

    // Persist pointer in Agency A and Agency B
    const savedA = await CrmTenantStoreService.create("ten_agency_a", "leads", rentalPointer, "usr_admin_a");
    const savedSaleA = await CrmTenantStoreService.create("ten_agency_a", "leads", salePointer, "usr_admin_a");
    const savedB = await CrmTenantStoreService.create("ten_agency_b", "leads", {
      ...rentalPointer,
      propertyId: "#RP5001",
    }, "usr_admin_b");
    assert.equal(savedA.isDetached, false);
    assert.equal(savedSaleA.isDetached, false);
    assert.equal(savedB.isDetached, false);

    // Super Admin soft-archives `shared_rental_1` from Piața Imobiliară
    await SharedLeadStoreService.archiveSharedLead("shared_rental_1");
    const activeSummaries = await SharedLeadStoreService.listSummaries();
    assert.equal(
      activeSummaries.some((g) => g.id === "shared_rental_1"),
      false,
      "Archived global listing must be excluded from active Piața Imobiliară summary list"
    );

    // Direct lookup by ID still resolves archived doc so Agency A & Agency B unedited pointers NEVER break!
    const hydratedA = await CrmTenantStoreService.getById("ten_agency_a", "leads", savedA.id);
    assert.ok(hydratedA);
    assert.equal(hydratedA.propertyId, "#RP1001");
    assert.equal(hydratedA.images.length, 3, "Unedited pointer must hydrate all 1600px images even after global soft-archive");
    assert.equal(hydratedA._globalHydrated, true);
    assert.equal(hydratedA.isDetached, false);
  });

  await runTest("4. Copy-on-Write forks ONLY the editing agency on >=1 field edit, media edit, CRM note, or stage move (Global Pool & Agency B untouched)", async () => {
    const { canonical: globalBase } = await SharedLeadStoreService.upsertSharedLead(
      makeGlobalProperty({
        id: "shared_cow_1",
        transactionType: "Vânzare",
        price: "210.000 €",
        title: "Apartament 3 camere | Dorobanti | Terasa",
        url: "https://www.olx.ro/d/oferta/dorobanti-3-cam-IDcow1.html",
      })
    );

    const makePointerFor = (propertyId: string) =>
      buildAgencyPointerFromGlobalLead({
        globalLead: globalBase,
        propertyId,
        formattedTitle: globalBase.title,
        formattedDescription: "📌 ID " + propertyId + "\n🏡 " + globalBase.title,
        transactionType: "Vânzare",
        agent: "Agent",
        author: "Admin",
        createdByName: "Admin",
        createdByEmail: "admin@test.ro",
      });

    // Verify all 4 trigger classes in pure decision helper
    const samplePtr = makePointerFor("#SP9001");
    assert.equal(shouldDetachAgencyRecord(samplePtr, { price: "199.000 €" }).reason, "field_edit");
    assert.equal(shouldDetachAgencyRecord(samplePtr, { images: ["https://cdn/new.jpg"] }).reason, "media_edit");
    assert.equal(shouldDetachAgencyRecord(samplePtr, { notes: "Proprietar flexibil" }).reason, "crm_link");
    assert.equal(shouldDetachAgencyRecord(samplePtr, { status: "Portofoliu" }).reason, "stage_progression");
    assert.equal(shouldDetachAgencyRecord(samplePtr, { status: "Sterse" }).detach, false, "Soft-delete tombstone must NOT bloat pointer");

    // Persist identical 1:1 pointers in Agency A and Agency B
    const docA = await CrmTenantStoreService.create("ten_agency_a", "leads", makePointerFor("#SP3001"), "usr_admin_a");
    const docB = await CrmTenantStoreService.create("ten_agency_b", "leads", makePointerFor("#SP4001"), "usr_admin_b");

    // Agent in Agency A edits 1 single field (price) via server store -> automatic Copy-on-Write fork!
    const updatedA = await CrmTenantStoreService.update("ten_agency_a", "leads", docA.id, {
      price: "198.500 €",
    });
    assert.ok(updatedA);
    assert.equal(updatedA.isDetached, true, "Editing 1 field MUST detach Agency A copy");
    assert.equal(updatedA.detachedReason, "field_edit");
    assert.equal(updatedA.price, "198.500 €");
    assert.equal(updatedA.images.length, 3, "Detached copy MUST materialize global photos before saving");
    assert.equal(updatedA.sourceGlobalId, "shared_cow_1", "Provenance preserved after fork");
    assert.equal(updatedA.normalizedSourceUrl, "https://olx.ro/d/oferta/dorobanti-3-cam-idcow1.html", "Dedup key preserved after fork");

    // Global Pool MUST remain 100% untouched
    const allGlobals = await SharedLeadStoreService.listCanonical();
    const globalAfter = allGlobals.find((g) => g.id === "shared_cow_1");
    assert.equal(globalAfter?.price, "210.000 €");
    assert.equal(globalAfter?.tenantId, undefined);

    // Agency B MUST remain 100% untouched & still an unedited 1:1 pointer
    const docBAfter = await CrmTenantStoreService.getById("ten_agency_b", "leads", docB.id);
    assert.equal(docBAfter?.price, "210.000 €");
    assert.equal(docBAfter?.isDetached, false);

    // Media isolation helper sanity check: global/external media is never treated as tenant-private
    assert.equal(isSharedOrExternalMediaUrl("https://cdn.example.com/global/1600px-living-1.jpg"), true);
    assert.equal(isTenantPrivateMediaUrl("https://cdn.example.com/global/1600px-living-1.jpg", "ten_agency_a"), false);
    assert.equal(isTenantPrivateMediaUrl("/api/media/object/tenants/ten_agency_a/properties/p1/img.webp", "ten_agency_a"), true);
    assert.equal(isTenantPrivateMediaUrl("/api/media/object/tenants/ten_agency_a/properties/p1/img.webp", "ten_agency_b"), false);
  });

  await runTest("5. Brand-new agency URL import & manual creation (Proprietate, Lead, Cerere; Închiriere & Vânzare) are strictly private per agency", async () => {
    const beforeGlobals = await SharedLeadStoreService.listCanonical();

    // Private URL import in Agency A (Închiriere)
    const privateUrlImport = await CrmTenantStoreService.create("ten_agency_a", "leads", {
      propertyId: "#RP7001",
      entityKind: "property",
      origin: "agency_url_import",
      isDetached: true,
      url: "https://www.imobiliare.ro/inchirieri-apartamente/bucuresti/exclusiv-secret-999",
      title: "Apartament exclusiv Agency A",
      description: "📌 ID #RP7001\n🏡 Apartament exclusiv Agency A",
      price: "1.100 €",
      zone: "Primăverii",
      transactionType: "Închiriere",
      status: "Portofoliu",
      notes: "Client VIP Agency A",
    }, "usr_agent_a");

    // Manual Vânzare Property + Manual Cerere + Converted Lead in Agency A
    const manualSaleProp = await CrmTenantStoreService.create("ten_agency_a", "leads", {
      propertyId: "#SP7002",
      entityKind: "property",
      origin: "agency_manual",
      isDetached: true,
      title: "Vilă exclusivă manuală Agency A",
      price: "850.000 €",
      zone: "Pipera",
      transactionType: "Vânzare",
      status: "Portofoliu",
    }, "usr_agent_a");
    const manualCerere = await CrmTenantStoreService.create("ten_agency_a", "leads", {
      propertyId: "#SR7003",
      entityKind: "cerere",
      origin: "agency_manual",
      isDetached: true,
      title: "Cerere cumpărare 4 camere Herăstrău",
      price: "400.000 €",
      zone: "Herăstrău",
      transactionType: "Vânzare",
      status: "Activa",
    }, "usr_agent_a");

    assert.equal(privateUrlImport.isSharedLead, false);
    assert.equal(privateUrlImport.isDetached, true);
    assert.equal(privateUrlImport.origin, "agency_url_import");
    assert.equal(manualSaleProp.isSharedLead, false);
    assert.equal(manualSaleProp.origin, "agency_manual");
    assert.equal(manualCerere.isSharedLead, false);
    assert.equal(manualCerere.origin, "agency_manual");

    // Global Pool MUST NOT gain any of these agency-private records
    const afterGlobals = await SharedLeadStoreService.listCanonical();
    assert.equal(afterGlobals.length, beforeGlobals.length, "Private agency properties MUST NEVER leak to Global Pool");

    // Agency B MUST NOT see, read, or mutate Agency A's records
    const agencyBList = await CrmTenantStoreService.list("ten_agency_b", "leads");
    assert.equal(agencyBList.some((d) => d.id === privateUrlImport.id || d.id === manualSaleProp.id || d.id === manualCerere.id), false);
    const crossRead = await CrmTenantStoreService.getById("ten_agency_b", "leads", privateUrlImport.id);
    assert.equal(crossRead, null, "Cross-tenant read must return null");
    await assert.rejects(
      () => CrmTenantStoreService.update("ten_agency_b", "leads", privateUrlImport.id, { price: "1 €" }),
      "Cross-tenant update must throw and be strictly blocked"
    );
  });

  await runTest("6. Agency soft-delete tombstone (`Sterse`) protects Global Pool & Agency B and preserves dedup URL across edits", async () => {
    const { canonical: globalDoc } = await SharedLeadStoreService.upsertSharedLead(
      makeGlobalProperty({
        id: "shared_tombstone_1",
        url: "https://www.olx.ro/d/oferta/tombstone-test-IDtomb1.html",
        transactionType: "Închiriere",
      })
    );

    const ptrA = buildAgencyPointerFromGlobalLead({
      globalLead: globalDoc,
      propertyId: "#RP8001",
      formattedTitle: globalDoc.title,
      formattedDescription: globalDoc.description,
      transactionType: "Închiriere",
      agent: "Agent A",
      author: "Admin A",
      createdByName: "Admin A",
      createdByEmail: "a@test.ro",
    });

    const createdA = await CrmTenantStoreService.create("ten_agency_a", "leads", ptrA, "usr_admin_a");
    // Soft-delete inside Agency A
    const tombstonedA = await CrmTenantStoreService.update("ten_agency_a", "leads", createdA.id, {
      status: "Sterse",
      deletedAt: new Date().toISOString(),
    });
    assert.equal(tombstonedA?.status, "Sterse");
    assert.equal(tombstonedA?.sourceGlobalId, "shared_tombstone_1");
    assert.equal(tombstonedA?.normalizedSourceUrl, normalizeCanonicalSourceUrl(globalDoc.url));

    // Global Pool remains active & Agency B can still import independently
    const allGlobals = await SharedLeadStoreService.listCanonical();
    const globalStillActive = allGlobals.find((g) => g.id === "shared_tombstone_1");
    assert.equal(globalStillActive?.globalStatus, "active");

    // Materialize helper test: even if title/price change drastically, normalizedSourceUrl & sourceGlobalId stay immutable
    const materialized = materializeDetachedAgencyCopy({
      agencyDoc: ptrA,
      globalBase: globalDoc,
      patch: { title: "Titlu complet schimbat în agenție", price: "900 €" },
      reason: "field_edit",
    });
    assert.equal(materialized.isDetached, true);
    assert.equal(materialized.sourceGlobalId, "shared_tombstone_1");
    assert.equal(materialized.normalizedSourceUrl, normalizeCanonicalSourceUrl(globalDoc.url));
    assert.equal(materialized.title, "Titlu complet schimbat în agenție");
    assert.equal(materialized.extractedData.crmData.descriere.titlu, "Titlu complet schimbat în agenție");
  });

  await runTest("7. Slim LeadSummary projection includes canonical provenance & stays strictly <= MAX_SUMMARY_BYTES", () => {
    const globalBase = makeGlobalProperty({ id: "shared_proj_1" });
    const ptr = buildAgencyPointerFromGlobalLead({
      globalLead: globalBase,
      propertyId: "#RP9901",
      formattedTitle: globalBase.title,
      formattedDescription: globalBase.description,
      transactionType: "Închiriere",
      agent: "Agent",
      author: "Admin",
      createdByName: "Admin",
      createdByEmail: "a@test.ro",
    });
    const summary = projectLeadToSummary(
      { ...ptr, id: "lead_proj_1", tenantId: "ten_agency_a" },
      { tenantId: "ten_agency_a" }
    );

    assert.equal(summary.origin, "global_pool_import");
    assert.equal(summary.isDetached, false);
    assert.equal(summary.sourceGlobalId, "shared_proj_1");
    assert.equal(summary.normalizedSourceUrl, "https://olx.ro/d/oferta/apartament-2-camere-aviatiei-idxyz123.html");
    const sizeBytes = estimateUtf8Bytes(summary);
    assert.ok(sizeBytes <= MAX_SUMMARY_BYTES, `Summary size ${sizeBytes} exceeds ${MAX_SUMMARY_BYTES}`);
  });

  // Cleanup temp directory
  try {
    fs.rmSync(testTempDir, { recursive: true, force: true });
  } catch {
    // ignore cleanup error
  }

  console.log(`\nCanonical + CoW + Isolation Suite: ${passed} passed, ${failed} failed.`);
  if (failed > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("Fatal test error:", err);
  process.exit(1);
});
