import assert from "node:assert/strict";
import { createDefaultMatchingConfigRecord } from "../../src/core/matching/cfg_matching-catalog";
import {
  evaluateMatchingBatch,
  evaluateMatchingProperty,
} from "../../src/core/matching/svc_matching-engine";
import {
  extractMatchingSnapshotFromLead,
  parseMatchingBoolean,
  parseMatchingNumber,
} from "../../src/core/matching/svc_matching-extractor";
import { MatchingWorkspaceService } from "../../src/core/matching/svc_matching-workspace";
import type {
  MatchingEntitySnapshot,
  MatchingScopeConfigRecord,
} from "../../src/core/matching/typ_matching";
import { CrmTenantStoreService } from "../../src/core/crm/svc_crm-tenant-store";
import type { Lead } from "../../src/services/leadsService";

function runSyncTest(name: string, fn: () => void): void {
  fn();
  console.log(`  ✓ ${name}`);
}

async function runAsyncTest(name: string, fn: () => Promise<void>): Promise<void> {
  await fn();
  console.log(`  ✓ ${name}`);
}

function makeRentSnapshot(id: string, values: Record<string, unknown>): MatchingEntitySnapshot {
  return { id, scope: "rent", values };
}

function makeSaleSnapshot(id: string, values: Record<string, unknown>): MatchingEntitySnapshot {
  return { id, scope: "sale", values };
}

function cloneConfigWithOverride(
  config: MatchingScopeConfigRecord,
  overrides: Record<string, Partial<{ round: 1 | 2 | 3 | 4; isEliminatory: boolean }>>
): MatchingScopeConfigRecord {
  return {
    ...config,
    version: config.version + 1,
    isDefault: false,
    attributes: config.attributes.map((rule) =>
      overrides[rule.attributeId]
        ? { ...rule, ...overrides[rule.attributeId] }
        : { ...rule }
    ),
  };
}

async function main(): Promise<void> {
  console.log("Running Phase 6 Matching Engine & CRM Integration tests...");

  const defaultRentConfig = createDefaultMatchingConfigRecord("rent");
  const defaultSaleConfig = createDefaultMatchingConfigRecord("sale");

  // 1. Immediate Round 1 elimination stops Rounds 2, 3, 4
  runSyncTest("Round 1 eliminatory mismatch eliminates immediately and skips Rounds 2–4", () => {
    const cerere = makeRentSnapshot("cer_1", {
      rent_attr_pret_maxim: 600,
      rent_attr_oras: "București",
      rent_attr_zone: ["Timpuri Noi", "Tineretului"],
      rent_attr_categorie: "Apartament",
      rent_attr_numar_camere: ["2 camere"],
      rent_attr_mobilare: "Mobilat",
      rent_attr_lift: true,
    });
    const propertyTooExpensive = makeRentSnapshot("prop_exp", {
      rent_attr_pret_maxim: 750,
      rent_attr_oras: "București",
      rent_attr_zone: ["Timpuri Noi"],
      rent_attr_categorie: "Apartament",
      rent_attr_numar_camere: ["2 camere"],
      rent_attr_mobilare: "Mobilat",
      rent_attr_lift: true,
    });

    const evalRes = evaluateMatchingProperty(
      "rent",
      defaultRentConfig,
      cerere,
      propertyTooExpensive
    );
    assert.equal(evalRes.eligible, false);
    assert.equal(evalRes.eliminatedInRound, 1);
    assert.equal(evalRes.overallScore, null);
    assert.ok(evalRes.eliminationReason && evalRes.eliminationReason.length > 0);
    assert.equal(evalRes.rounds[1].executed, true);
    assert.equal(evalRes.rounds[1].eliminatedInThisRound, true);
    assert.equal(evalRes.rounds[2].executed, false);
    assert.equal(evalRes.rounds[2].score, null);
    assert.equal(evalRes.rounds[3].executed, false);
    assert.equal(evalRes.rounds[4].executed, false);
  });

  // 2. Round 2 eliminatory vs preferential behavior
  runSyncTest("Round 2 eliminates on eliminatory mismatch but continues on preferential mismatch", () => {
    const cerere = makeRentSnapshot("cer_2", {
      rent_attr_pret_maxim: 700,
      rent_attr_oras: "București",
      rent_attr_zone: ["Unirii"],
      rent_attr_categorie: "Apartament",
      rent_attr_numar_camere: ["2 camere"],
      rent_attr_mobilare: "Mobilat",
      rent_attr_compartimentare: "Decomandat", // Round 2 preferential
    });

    const propBadMobilare = makeRentSnapshot("prop_r2_elim", {
      rent_attr_pret_maxim: 650,
      rent_attr_oras: "București",
      rent_attr_zone: ["Unirii"],
      rent_attr_categorie: "Apartament",
      rent_attr_numar_camere: ["2 camere"],
      rent_attr_mobilare: "Nemobilat",
      rent_attr_compartimentare: "Decomandat",
    });

    const propBadCompartimentare = makeRentSnapshot("prop_r2_pref", {
      rent_attr_pret_maxim: 650,
      rent_attr_oras: "București",
      rent_attr_zone: ["Unirii"],
      rent_attr_categorie: "Apartament",
      rent_attr_numar_camere: ["2 camere"],
      rent_attr_mobilare: "Mobilat",
      rent_attr_compartimentare: "Semidecomandat",
    });

    const resElim = evaluateMatchingProperty("rent", defaultRentConfig, cerere, propBadMobilare);
    assert.equal(resElim.eligible, false);
    assert.equal(resElim.eliminatedInRound, 2);
    assert.equal(resElim.rounds[1].passed, true);
    assert.equal(resElim.rounds[2].eliminatedInThisRound, true);
    assert.equal(resElim.rounds[3].executed, false);
    assert.equal(resElim.rounds[4].executed, false);

    const resPref = evaluateMatchingProperty(
      "rent",
      defaultRentConfig,
      cerere,
      propBadCompartimentare
    );
    assert.equal(resPref.eligible, true);
    assert.equal(resPref.eliminatedInRound, null);
    assert.equal(resPref.rounds[1].score, 100); // 3/3
    assert.equal(resPref.rounds[2].score, 75); // 3/4
    assert.equal(resPref.rounds[3].score, null); // N/A
    assert.equal(resPref.rounds[4].score, null); // N/A
    // Overall = (3 + 3) / (3 + 4) = 6/7 = 85.71% (NOT average of 100 and 75 = 87.5%)
    assert.equal(resPref.overallScore, 85.71);
  });

  // 3. ZERO hardcoded eliminatory rules — Engine obeys persisted config dynamically
  runSyncTest("Engine strictly obeys persisted Super Admin config (no hardcoded eliminatory rules)", () => {
    const cerere = makeRentSnapshot("cer_cfg", {
      rent_attr_pret_maxim: 800,
      rent_attr_mobilare: "Mobilat",
      rent_attr_lift: true,
    });
    const property = makeRentSnapshot("prop_cfg", {
      rent_attr_pret_maxim: 750,
      rent_attr_mobilare: "Nemobilat",
      rent_attr_lift: false,
    });

    // Under default config: mobilare is eliminatory in R2 -> eliminated in R2
    const underDefault = evaluateMatchingProperty("rent", defaultRentConfig, cerere, property);
    assert.equal(underDefault.eligible, false);
    assert.equal(underDefault.eliminatedInRound, 2);

    // Custom config A: make mobilare preferential -> property becomes eligible!
    const configMobilarePref = cloneConfigWithOverride(defaultRentConfig, {
      rent_attr_mobilare: { isEliminatory: false },
    });
    const underCustomA = evaluateMatchingProperty("rent", configMobilarePref, cerere, property);
    assert.equal(underCustomA.eligible, true);
    assert.equal(underCustomA.totalFilledAttributes, 3);
    assert.equal(underCustomA.totalMatchedAttributes, 1);
    assert.equal(underCustomA.overallScore, 33.33);

    // Custom config B: move lift to Round 1 & mark eliminatory -> eliminated in R1!
    const configLiftR1Elim = cloneConfigWithOverride(configMobilarePref, {
      rent_attr_lift: { round: 1, isEliminatory: true },
    });
    const underCustomB = evaluateMatchingProperty("rent", configLiftR1Elim, cerere, property);
    assert.equal(underCustomB.eligible, false);
    assert.equal(underCustomB.eliminatedInRound, 1);
    assert.equal(underCustomB.rounds[2].executed, false);
  });

  // 4. Multi-select OR logic (single match count regardless of overlap size)
  runSyncTest("Multi-select uses OR intersection and counts as exactly 1 match", () => {
    const cerere = makeRentSnapshot("cer_ms", {
      rent_attr_zone: ["Aviației", "Floreasca"],
      rent_attr_transport_metrou: ["Aurel Vlaicu", "Pipera"],
    });
    const propSingleOverlap = makeRentSnapshot("prop_ms_1", {
      rent_attr_zone: ["Aviației"],
      rent_attr_transport_metrou: ["Pipera", "Aurel Vlaicu"],
    });
    const propNoOverlap = makeRentSnapshot("prop_ms_0", {
      rent_attr_zone: ["Aviației"],
      rent_attr_transport_metrou: ["Berceni"],
    });

    const eval1 = evaluateMatchingProperty("rent", defaultRentConfig, cerere, propSingleOverlap);
    assert.equal(eval1.eligible, true);
    assert.equal(eval1.totalFilledAttributes, 2);
    assert.equal(eval1.totalMatchedAttributes, 2);
    assert.equal(eval1.overallScore, 100);

    const eval0 = evaluateMatchingProperty("rent", defaultRentConfig, cerere, propNoOverlap);
    assert.equal(eval0.eligible, true);
    assert.equal(eval0.totalFilledAttributes, 2);
    assert.equal(eval0.totalMatchedAttributes, 1);
    assert.equal(eval0.overallScore, 50);
  });

  // 5. Boolean false === false matches; false vs true mismatches; false vs null mismatches
  runSyncTest("Boolean comparison treats false as a valid value (false === false matches)", () => {
    const cerere = makeRentSnapshot("cer_bool", {
      rent_attr_lift: false,
      rent_attr_rampe_dizabilitati: false,
    });
    const propMatch = makeRentSnapshot("prop_bool_ok", {
      rent_attr_lift: false,
      rent_attr_rampe_dizabilitati: false,
    });
    const propMismatchAndMissing = makeRentSnapshot("prop_bool_bad", {
      rent_attr_lift: true,
      rent_attr_rampe_dizabilitati: null,
    });

    const ok = evaluateMatchingProperty("rent", defaultRentConfig, cerere, propMatch);
    assert.equal(ok.eligible, true);
    assert.equal(ok.totalFilledAttributes, 2);
    assert.equal(ok.totalMatchedAttributes, 2);
    assert.equal(ok.overallScore, 100);

    const bad = evaluateMatchingProperty("rent", defaultRentConfig, cerere, propMismatchAndMissing);
    assert.equal(bad.eligible, true);
    assert.equal(bad.totalFilledAttributes, 2);
    assert.equal(bad.totalMatchedAttributes, 0);
    assert.equal(bad.overallScore, 0);
  });

  // 6. Numeric operators (lte, gte, range min/max) & empty/extra fields handling
  runSyncTest("Numeric range/lte/gte, missing property values, two-empty non-match, and extra property fields", () => {
    const cerere = makeRentSnapshot("cer_num", {
      rent_attr_pret_maxim: 900, // lte
      rent_attr_suprafata_utila: { min: 55, max: 80 }, // range
      rent_attr_an_constructie: { min: 2015, max: null }, // min-only range
      rent_attr_locuri_parcare: 1, // gte
      rent_attr_disponibilitate: "", // empty -> must be skipped, NEVER match
    });

    const prop = makeRentSnapshot("prop_num", {
      rent_attr_pret_maxim: 850,
      rent_attr_suprafata_utila: 68,
      rent_attr_an_constructie: 2020,
      rent_attr_locuri_parcare: 2,
      rent_attr_disponibilitate: "", // empty on both sides -> skipped, NOT matched!
      rent_attr_sursa_incalzire: "Centrală proprie", // extra property attribute -> ignored
    });

    const evalRes = evaluateMatchingProperty("rent", defaultRentConfig, cerere, prop);
    assert.equal(evalRes.eligible, true);
    assert.equal(evalRes.totalFilledAttributes, 4);
    assert.equal(evalRes.totalMatchedAttributes, 4);
    assert.equal(evalRes.overallScore, 100);

    // Completely empty cerere -> N/A across all rounds, zero division-by-zero
    const emptyCerere = makeRentSnapshot("cer_empty", {});
    const emptyEval = evaluateMatchingProperty("rent", defaultRentConfig, emptyCerere, prop);
    assert.equal(emptyEval.eligible, true);
    assert.equal(emptyEval.totalFilledAttributes, 0);
    assert.equal(emptyEval.overallScore, null);
    assert.equal(emptyEval.rounds[1].score, null);
    assert.equal(emptyEval.rounds[2].score, null);
    assert.equal(emptyEval.rounds[3].score, null);
    assert.equal(emptyEval.rounds[4].score, null);
  });

  // 7. Overall score formula != average of round percentages & deterministic batch sorting
  runSyncTest("Overall score uses total matched / total filled (not round average) and sorts deterministically", () => {
    const cerere = makeRentSnapshot("cer_sort", {
      // Round 1 (1 filled)
      rent_attr_pret_maxim: 1000,
      // Round 2 (3 filled, all preferential except camere)
      rent_attr_numar_camere: ["2 camere"],
      rent_attr_compartimentare: "Decomandat",
      rent_attr_utilare: "Utilat",
      // Round 3 (1 filled)
      rent_attr_lift: true,
    });

    // Prop A: R1 1/1 (100%), R2 1/3 (33.33%), R3 1/1 (100%) -> Overall = 3/5 = 60% (avg would be 77.78%)
    const propA = makeRentSnapshot("prop_a", {
      rent_attr_pret_maxim: 900,
      rent_attr_numar_camere: ["2 camere"],
      rent_attr_compartimentare: "Semidecomandat",
      rent_attr_utilare: "Neutilat",
      rent_attr_lift: true,
    });
    // Prop B: 5/5 = 100%
    const propB = makeRentSnapshot("prop_b", {
      rent_attr_pret_maxim: 950,
      rent_attr_numar_camere: ["2 camere"],
      rent_attr_compartimentare: "Decomandat",
      rent_attr_utilare: "Utilat",
      rent_attr_lift: true,
    });
    // Prop C: Same score as Prop A (60%), deterministic tie-break by propertyId ("prop_a" < "prop_c")
    const propC = makeRentSnapshot("prop_c", {
      rent_attr_pret_maxim: 900,
      rent_attr_numar_camere: ["2 camere"],
      rent_attr_compartimentare: "Semidecomandat",
      rent_attr_utilare: "Neutilat",
      rent_attr_lift: true,
    });
    // Prop D: Eliminated in R1
    const propD = makeRentSnapshot("prop_d", {
      rent_attr_pret_maxim: 1400,
      rent_attr_numar_camere: ["2 camere"],
    });

    const batch = evaluateMatchingBatch(
      "rent",
      defaultRentConfig,
      cerere,
      [propC, propD, propA, propB]
    );
    assert.equal(batch.totalEvaluated, 4);
    assert.equal(batch.eligibleResults.length, 3);
    assert.equal(batch.eliminatedResults.length, 1);
    assert.equal(batch.eliminatedResults[0].propertyId, "prop_d");
    assert.deepEqual(
      batch.eligibleResults.map((r) => r.propertyId),
      ["prop_b", "prop_a", "prop_c"]
    );
    assert.equal(batch.eligibleResults[0].overallScore, 100);
    assert.equal(batch.eligibleResults[1].overallScore, 60);
    assert.equal(batch.eligibleResults[2].overallScore, 60);
  });

  // 8. Strict rent vs sale isolation (engine rejects cross-scope)
  runSyncTest("Engine rejects cross-scope evaluations between rent and sale", () => {
    const rentCerere = makeRentSnapshot("cer_r", { rent_attr_pret_maxim: 600 });
    const saleProp = makeSaleSnapshot("prop_s", { sale_attr_pret_maxim: 120000 });

    assert.throws(() => evaluateMatchingProperty("rent", defaultRentConfig, rentCerere, saleProp));
    assert.throws(() => evaluateMatchingProperty("sale", defaultSaleConfig, rentCerere, saleProp));
  });

  // 9. Romanian CRM parsers & Lead snapshot extraction (rent & sale)
  runSyncTest("CRM Lead extractor parses Romanian values and preserves rent/sale scope data", () => {
    assert.equal(parseMatchingNumber("1.500 €"), 1500);
    assert.equal(parseMatchingNumber("65,5 mp"), 65.5);
    assert.equal(parseMatchingNumber("Fără"), 0);
    assert.equal(parseMatchingBoolean("Nu"), false);
    assert.equal(parseMatchingBoolean("Da"), true);

    const nowIso = new Date().toISOString();
    const rentCerereLead: Lead = {
      id: "lead_rent_cer_1",
      propertyId: "RR1001",
      url: "",
      entityKind: "cerere",
      transactionType: "Închiriere",
      categoria: "Apartamente",
      status: "Calificat",
      title: "Cerere 2 camere Timpuri Noi",
      price: "700 EUR",
      zone: "Timpuri Noi, Tineretului",
      rooms: "2 camere",
      ownerName: "Popescu Andrei",
      ownerPhone: "",
      createdAt: nowIso,
      updatedAt: nowIso,
      criteriiFormular: {
        propertyCity: "București",
        buildingType: "Apartament",
        mobilare: "Completă",
        lift: "Da",
        suprafataUtilaMin: "50",
        suprafataUtilaMax: "75",
      } as unknown as Lead["criteriiFormular"],
    };

    const rentPropLead: Lead = {
      id: "lead_rent_prop_1",
      propertyId: "RP1001",
      url: "",
      entityKind: "property",
      transactionType: "Închiriere",
      categoria: "Apartamente",
      status: "Portofoliu",
      title: "Apartament 2 camere Timpuri Noi",
      price: "650 €",
      zone: "Timpuri Noi",
      rooms: "2 camere",
      usefulArea: 62,
      ownerName: "Proprietar Test",
      ownerPhone: "",
      createdAt: nowIso,
      updatedAt: nowIso,
      criteriiFormular: {
        propertyCity: "București",
        buildingType: "Apartament",
        mobilare: "Completă",
        lift: "Da",
        suprafataUtila: "62",
      } as unknown as Lead["criteriiFormular"],
    };

    const cerSnap = extractMatchingSnapshotFromLead("rent", "cerere", rentCerereLead);
    const propSnap = extractMatchingSnapshotFromLead("rent", "property", rentPropLead);

    assert.equal(cerSnap.values.rent_attr_pret_maxim, 700);
    assert.equal(cerSnap.values.rent_attr_lift, true);
    assert.deepEqual(cerSnap.values.rent_attr_suprafata_utila, { min: 50, max: 75 });
    assert.equal(propSnap.values.rent_attr_pret_maxim, 650);
    assert.equal(propSnap.values.rent_attr_suprafata_utila, 62);

    const evalRes = evaluateMatchingProperty("rent", defaultRentConfig, cerSnap, propSnap);
    assert.equal(evalRes.eligible, true);
    assert.equal(evalRes.overallScore, 100);
  });

  // 10. End-to-end MatchingWorkspaceService: scope isolation + workflow decisions persistence
  await runAsyncTest(
    "MatchingWorkspaceService isolates rent vs sale CRM records and persists workflow decisions",
    async () => {
      const tenantId = `tenant_matching_p6_${Date.now()}`;

      // Seed 1 Rent Cerere, 2 Rent Properties (1 eligible, 1 eliminated), 1 Sale Cerere, 1 Sale Property
      await CrmTenantStoreService.create(
        tenantId,
        "leads",
        {
          id: "cer_rent_1",
          propertyId: "RR1001",
          entityKind: "cerere",
          leadType: "Chirias",
          transactionType: "Închiriere",
          status: "Calificat",
          title: "Cerere Închiriere 2 camere Unirii",
          ownerName: "Ionescu Maria",
          price: "700 €",
          zone: "Unirii, Timpuri Noi",
          rooms: "2 camere",
          criteriiFormular: {
            propertyCity: "București",
            buildingType: "Apartament",
            mobilare: "Completă",
          },
        },
        "test_actor"
      );

      await CrmTenantStoreService.create(
        tenantId,
        "leads",
        {
          id: "prop_rent_ok",
          propertyId: "RP1001",
          entityKind: "property",
          leadType: "Proprietar",
          transactionType: "Închiriere",
          status: "Portofoliu",
          title: "Apartament 2 camere Unirii",
          price: "650 €",
          zone: "Unirii",
          rooms: "2 camere",
          criteriiFormular: {
            propertyCity: "București",
            buildingType: "Apartament",
            mobilare: "Completă",
          },
        },
        "test_actor"
      );

      await CrmTenantStoreService.create(
        tenantId,
        "leads",
        {
          id: "prop_rent_elim",
          propertyId: "RP1002",
          entityKind: "property",
          leadType: "Proprietar",
          transactionType: "Închiriere",
          status: "Portofoliu",
          title: "Apartament 2 camere Pipera scump",
          price: "1.200 €",
          zone: "Pipera",
          rooms: "2 camere",
          criteriiFormular: {
            propertyCity: "București",
            buildingType: "Apartament",
            mobilare: "Completă",
          },
        },
        "test_actor"
      );

      await CrmTenantStoreService.create(
        tenantId,
        "leads",
        {
          id: "cer_sale_1",
          propertyId: "SR2001",
          entityKind: "cerere",
          leadType: "Cumparator",
          transactionType: "Vânzare",
          status: "Calificat",
          title: "Cerere Vânzare 3 camere Titan",
          ownerName: "Georgescu Dan",
          price: "150.000 €",
          zone: "Titan",
          rooms: "3 camere",
          criteriiFormular: {
            propertyCity: "București",
            buildingType: "Apartament",
            mobilare: "Fără",
          },
        },
        "test_actor"
      );

      await CrmTenantStoreService.create(
        tenantId,
        "leads",
        {
          id: "prop_sale_ok",
          propertyId: "SP2001",
          entityKind: "property",
          leadType: "Proprietar",
          transactionType: "Vânzare",
          status: "Portofoliu",
          title: "Apartament 3 camere Titan",
          price: "145.000 €",
          zone: "Titan",
          rooms: "3 camere",
          criteriiFormular: {
            propertyCity: "București",
            buildingType: "Apartament",
            mobilare: "Fără",
          },
        },
        "test_actor"
      );

      // Verify Rent workspace contains ONLY rent records & excludes eliminated properties
      const rentWorkspace = await MatchingWorkspaceService.getWorkspacePayloadAsync(
        tenantId,
        "rent"
      );
      assert.equal(rentWorkspace.scope, "rent");
      assert.equal(rentWorkspace.cereri.length, 1);
      assert.equal(rentWorkspace.cereri[0].id, "cer_rent_1");
      assert.equal(rentWorkspace.propertiesCount, 2);
      assert.equal(rentWorkspace.matches.length, 1);
      assert.equal(rentWorkspace.matches[0].propertyId, "prop_rent_ok");
      assert.equal(rentWorkspace.matches[0].workflowStatus, "Noi");
      assert.equal(rentWorkspace.countsByTab.Noi, 1);

      // Verify Diagnostics reveals eliminated property separately
      const rentDiagnostics = await MatchingWorkspaceService.getDiagnosticsPayloadAsync(
        tenantId,
        "rent",
        "cer_rent_1"
      );
      assert.equal(rentDiagnostics.eligible.length, 1);
      assert.equal(rentDiagnostics.eliminated.length, 1);
      assert.equal(rentDiagnostics.eliminated[0].property.id, "prop_rent_elim");
      assert.equal(rentDiagnostics.eliminated[0].evaluation.eliminatedInRound, 1);

      // Verify Sale workspace is strictly isolated from Rent
      const saleWorkspace = await MatchingWorkspaceService.getWorkspacePayloadAsync(
        tenantId,
        "sale"
      );
      assert.equal(saleWorkspace.scope, "sale");
      assert.equal(saleWorkspace.cereri.length, 1);
      assert.equal(saleWorkspace.cereri[0].id, "cer_sale_1");
      assert.equal(saleWorkspace.matches.length, 1);
      assert.equal(saleWorkspace.matches[0].propertyId, "prop_sale_ok");

      // Verify workflow decision transition persists and moves item across tabs
      await MatchingWorkspaceService.updateMatchDecisionAsync({
        tenantId,
        scope: "rent",
        cerereId: "cer_rent_1",
        propertyId: "prop_rent_ok",
        status: "Propuse",
        actorUid: "uid_agent_1",
        actorEmail: "agent@brokr.ro",
      });

      const rentAfterUpdate = await MatchingWorkspaceService.getWorkspacePayloadAsync(
        tenantId,
        "rent"
      );
      assert.equal(rentAfterUpdate.matches[0].workflowStatus, "Propuse");
      assert.equal(rentAfterUpdate.countsByTab.Noi, 0);
      assert.equal(rentAfterUpdate.countsByTab.Propuse, 1);

      // Verify cross-scope decision update is rejected
      await assert.rejects(() =>
        MatchingWorkspaceService.updateMatchDecisionAsync({
          tenantId,
          scope: "sale",
          cerereId: "cer_rent_1",
          propertyId: "prop_rent_ok",
          status: "Vizionare",
          actorUid: "uid_agent_1",
          actorEmail: "agent@brokr.ro",
        })
      );
    }
  );

  console.log("All Phase 6 Matching Engine & CRM Integration tests PASSED!");
}

main().catch((err) => {
  console.error("Phase 6 Matching tests FAILED:", err);
  process.exit(1);
});
