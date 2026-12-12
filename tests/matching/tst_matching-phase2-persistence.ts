import assert from "node:assert/strict";
import {
  buildDefaultAttributeRules,
  getMatchingCatalog,
} from "../../src/core/matching/cfg_matching-catalog";
import { validateMatchingConfigInput } from "../../src/core/matching/svc_matching-config-validator";
import { moveMatchingAttributeToRound } from "../../src/core/matching/svc_matching-rule-ops";
import { MatchingConfigRepository } from "../../src/core/matching/repo_matching-config";
import type { MatchingScope } from "../../src/core/matching/typ_matching";

async function run(): Promise<void> {
  console.log("Running Phase 2 Matching Data Model, Validation & Persistence Tests...");

  // 1. Catalog integrity & strict separation between rent and sale
  const rentCatalog = getMatchingCatalog("rent");
  const saleCatalog = getMatchingCatalog("sale");

  const rentIds = new Set(rentCatalog.attributes.map((a) => a.id));
  const saleIds = new Set(saleCatalog.attributes.map((a) => a.id));
  assert.equal(rentIds.size, rentCatalog.attributes.length, "Rent attribute IDs must be unique");
  assert.equal(saleIds.size, saleCatalog.attributes.length, "Sale attribute IDs must be unique");

  for (const id of rentIds) {
    assert.ok(!saleIds.has(id), `Cross-scope ID collision detected: ${id}`);
  }

  // Verify default round & eliminatory policy for both scopes
  const verifyDefaultPolicy = (scope: MatchingScope) => {
    const catalog = getMatchingCatalog(scope);
    const round1 = catalog.attributes.filter((a) => a.defaultRound === 1);
    const round2 = catalog.attributes.filter((a) => a.defaultRound === 2);
    const round3 = catalog.attributes.filter((a) => a.defaultRound === 3);
    const round4 = catalog.attributes.filter((a) => a.defaultRound === 4);

    assert.ok(round1.length > 0, `${scope}: Round 1 must have attributes`);
    assert.ok(round2.length > 0, `${scope}: Round 2 must have attributes`);
    assert.ok(round3.length > 0, `${scope}: Round 3 must have attributes`);
    assert.ok(round4.length > 0, `${scope}: Round 4 must have attributes`);

    // Round 1: ALL eliminatory
    assert.ok(
      round1.every((a) => a.defaultIsEliminatory === true),
      `${scope}: All Round 1 default attributes must be eliminatory`
    );

    // Round 2: ONLY Categorie, Număr camere, Mobilare eliminatory; rest preferential
    const expectedR2Elim = new Set([
      `${scope}_attr_categorie`,
      `${scope}_attr_numar_camere`,
      `${scope}_attr_mobilare`,
    ]);
    for (const attr of round2) {
      assert.equal(
        attr.defaultIsEliminatory,
        expectedR2Elim.has(attr.id),
        `${scope}: Round 2 default eliminatory mismatch for ${attr.id}`
      );
    }

    // Round 3 & Round 4: ALL preferential
    assert.ok(
      round3.every((a) => a.defaultIsEliminatory === false),
      `${scope}: All Round 3 default attributes must be preferential`
    );
    assert.ok(
      round4.every((a) => a.defaultIsEliminatory === false),
      `${scope}: All Round 4 default attributes must be preferential`
    );

    // Every attribute must reference a valid category & section in the same scope
    const catIds = new Set(catalog.categories.map((c) => c.id));
    const secIds = new Set(catalog.sections.map((s) => s.id));
    for (const attr of catalog.attributes) {
      assert.equal(attr.scope, scope);
      assert.ok(catIds.has(attr.categoryId), `Unknown categoryId ${attr.categoryId}`);
      assert.ok(secIds.has(attr.sectionId), `Unknown sectionId ${attr.sectionId}`);
    }
  };

  verifyDefaultPolicy("rent");
  verifyDefaultPolicy("sale");

  // Verify exact section order & naming mirror Închirieri > Proprietăți and Vânzări > Proprietăți
  assert.deepEqual(
    rentCatalog.sections.map((s) => s.label),
    ["Profil chiriaș", "Preț și condiții", "Apartament", "Bloc", "Cartier", "Transport"],
    "Rent sections must mirror Închirieri > Proprietăți exactly"
  );
  assert.deepEqual(
    saleCatalog.sections.map((s) => s.label),
    ["Profil cumpărător", "Preț și condiții", "Apartament", "Bloc", "Cartier", "Transport"],
    "Sale sections must mirror Vânzări > Proprietăți exactly"
  );

  console.log("✓ Catalog integrity, Property section alignment & default 4-round eliminatory policy verified");

  // 2. Validator checks
  const validRentRules = buildDefaultAttributeRules("rent");
  const validRes = validateMatchingConfigInput("rent", { attributes: validRentRules });
  assert.equal(validRes.valid, true, "Default rent config must pass validation");
  assert.equal(validRes.rules.length, rentCatalog.attributes.length);

  // Reject missing attribute
  const missingRes = validateMatchingConfigInput("rent", {
    attributes: validRentRules.slice(1),
  });
  assert.equal(missingRes.valid, false);
  assert.ok(missingRes.errors.some((e) => e.code === "MISSING_ATTRIBUTE"));

  // Reject duplicate attribute
  const dupRes = validateMatchingConfigInput("rent", {
    attributes: [...validRentRules, validRentRules[0]],
  });
  assert.equal(dupRes.valid, false);
  assert.ok(dupRes.errors.some((e) => e.code === "DUPLICATE_ATTRIBUTE"));

  // Reject cross-scope attribute injection (sale attribute in rent config)
  const crossScopeRules = [...validRentRules];
  crossScopeRules[0] = {
    ...crossScopeRules[0],
    attributeId: "sale_attr_pret_maxim",
  };
  const crossRes = validateMatchingConfigInput("rent", { attributes: crossScopeRules });
  assert.equal(crossRes.valid, false);
  assert.ok(crossRes.errors.some((e) => e.code === "UNKNOWN_ATTRIBUTE"));

  // Reject moving an attribute to a different section
  const wrongSectionRules = [...validRentRules];
  const targetWrongSec =
    wrongSectionRules[0].sectionId === "rent_sec_bloc"
      ? "rent_sec_transport"
      : "rent_sec_bloc";
  wrongSectionRules[0] = {
    ...wrongSectionRules[0],
    sectionId: targetWrongSec,
  };
  const secRes = validateMatchingConfigInput("rent", { attributes: wrongSectionRules });
  assert.equal(secRes.valid, false);
  assert.ok(secRes.errors.some((e) => e.code === "INVALID_SECTION"));

  // Reject invalid round (5) and non-boolean isEliminatory
  const badRoundRules = [...validRentRules] as any[];
  badRoundRules[0] = { ...badRoundRules[0], round: 5 };
  const badRoundRes = validateMatchingConfigInput("rent", { attributes: badRoundRules });
  assert.equal(badRoundRes.valid, false);
  assert.ok(badRoundRes.errors.some((e) => e.code === "INVALID_ROUND"));

  const badBoolRules = [...validRentRules] as any[];
  badBoolRules[0] = { ...badBoolRules[0], isEliminatory: "yes" };
  const badBoolRes = validateMatchingConfigInput("rent", { attributes: badBoolRules });
  assert.equal(badBoolRes.valid, false);
  assert.ok(badBoolRes.errors.some((e) => e.code === "INVALID_ELIMINATORY_FLAG"));

  console.log("✓ Strict config validator rejections verified (missing, duplicate, cross-scope, cross-section, bad round/bool)");

  // 3. Repository persistence & strict rent/sale independence
  const initialRent = await MatchingConfigRepository.getConfigAsync("rent");
  const initialSale = await MatchingConfigRepository.getConfigAsync("sale");
  assert.equal(initialRent.scope, "rent");
  assert.equal(initialSale.scope, "sale");
  assert.equal(initialRent.isDefault, true);
  assert.equal(initialSale.isDefault, true);

  // Mutate ONLY rent: move rent_attr_lift to Round 1 and mark eliminatory
  const modifiedRentRules = initialRent.attributes.map((rule) =>
    rule.attributeId === "rent_attr_lift"
      ? { ...rule, round: 1 as const, isEliminatory: true }
      : rule
  );
  const savedRent = await MatchingConfigRepository.saveConfigAsync(
    "rent",
    { attributes: modifiedRentRules },
    "admin@test.ro"
  );
  assert.equal(savedRent.isDefault, false);
  assert.equal(savedRent.version, initialRent.version + 1);
  const liftRule = savedRent.attributes.find((a) => a.attributeId === "rent_attr_lift");
  assert.equal(liftRule?.round, 1);
  assert.equal(liftRule?.isEliminatory, true);

  // Verify sale was completely unaffected
  const saleAfterRentChange = await MatchingConfigRepository.getConfigAsync("sale");
  assert.equal(saleAfterRentChange.isDefault, true);
  assert.equal(saleAfterRentChange.version, initialSale.version);
  const saleLift = saleAfterRentChange.attributes.find((a) => a.attributeId === "sale_attr_lift");
  assert.equal(saleLift?.round, 3);
  assert.equal(saleLift?.isEliminatory, false);

  // Mutate sale separately
  const modifiedSaleRules = saleAfterRentChange.attributes.map((rule) =>
    rule.attributeId === "sale_attr_tva"
      ? { ...rule, round: 1 as const, isEliminatory: true }
      : rule
  );
  const savedSale = await MatchingConfigRepository.saveConfigAsync(
    "sale",
    { attributes: modifiedSaleRules },
    "admin@test.ro"
  );
  assert.equal(savedSale.isDefault, false);

  // Reset ONLY rent -> sale must remain modified!
  const resetRent = await MatchingConfigRepository.resetConfigAsync("rent", "admin@test.ro");
  assert.equal(resetRent.isDefault, true);
  const resetLift = resetRent.attributes.find((a) => a.attributeId === "rent_attr_lift");
  assert.equal(resetLift?.round, 3);
  assert.equal(resetLift?.isEliminatory, false);

  const saleAfterRentReset = await MatchingConfigRepository.getConfigAsync("sale");
  assert.equal(saleAfterRentReset.isDefault, false);
  const saleTva = saleAfterRentReset.attributes.find((a) => a.attributeId === "sale_attr_tva");
  assert.equal(saleTva?.round, 1);
  assert.equal(saleTva?.isEliminatory, true);

  // Clean up: reset sale too
  const resetSale = await MatchingConfigRepository.resetConfigAsync("sale", "admin@test.ro");
  assert.equal(resetSale.isDefault, true);

  // 4. Phase 4 section-locked move invariants
  const movedToEmptyRound = moveMatchingAttributeToRound("rent", validRentRules, {
    attributeId: "rent_attr_pret_maxim",
    targetSectionId: "rent_sec_pret_conditii",
    targetRound: 4,
  });
  assert.equal(movedToEmptyRound.moved, true);
  assert.equal(movedToEmptyRound.rules.length, validRentRules.length);
  const movedPret = movedToEmptyRound.rules.find((r) => r.attributeId === "rent_attr_pret_maxim");
  assert.equal(movedPret?.round, 4);
  assert.equal(movedPret?.sectionId, "rent_sec_pret_conditii");
  assert.equal(movedPret?.isEliminatory, true, "Eliminatory state must be preserved on round move");

  // Reject cross-section move
  const blockedCrossSection = moveMatchingAttributeToRound("rent", validRentRules, {
    attributeId: "rent_attr_pret_maxim",
    targetSectionId: "rent_sec_bloc",
    targetRound: 2,
  });
  assert.equal(blockedCrossSection.moved, false);
  assert.equal(blockedCrossSection.reason, "SECTION_MISMATCH");

  // Reject cross-scope attribute move
  const blockedCrossScope = moveMatchingAttributeToRound("rent", validRentRules, {
    attributeId: "sale_attr_pret_maxim",
    targetSectionId: "sale_sec_pret_conditii",
    targetRound: 2,
  });
  assert.equal(blockedCrossScope.moved, false);
  assert.equal(blockedCrossScope.reason, "UNKNOWN_ATTRIBUTE");

  // No-op when dropping on the same round
  const sameRoundNoOp = moveMatchingAttributeToRound("rent", validRentRules, {
    attributeId: "rent_attr_pret_maxim",
    targetSectionId: "rent_sec_pret_conditii",
    targetRound: 1,
  });
  assert.equal(sameRoundNoOp.moved, false);
  assert.equal(sameRoundNoOp.reason, "SAME_ROUND");

  // 5. Phase 5 canonical intra-section ordering (mirrors Închirieri/Vânzări > Proprietăți)
  const rentApartamentCanonical = rentCatalog.attributes
    .filter((a) => a.sectionId === "rent_sec_imobil")
    .sort((a, b) => a.defaultOrder - b.defaultOrder)
    .map((a) => a.label);
  assert.deepEqual(
    rentApartamentCanonical,
    [
      "Categorie",
      "Compartimentare",
      "Camere",
      "Băi",
      "Etaj",
      "Etaje bloc",
      "Mobilare",
      "Utilare",
      "Tip parcare",
      "Locuri parcare",
      "Oraș",
      "Zonă",
      "Anul construcției",
      "Suprafață utilă (mp)",
      "Suprafață construită (mp)",
      "Sursă încălzire",
      "Metodă încălzire",
      "Sursă răcire",
      "Metodă răcire",
    ],
    "Rent Apartament attributes must follow exact Închirieri > Proprietăți order"
  );

  const rentPretCanonical = rentCatalog.attributes
    .filter((a) => a.sectionId === "rent_sec_pret_conditii")
    .sort((a, b) => a.defaultOrder - b.defaultOrder)
    .map((a) => a.label);
  assert.deepEqual(
    rentPretCanonical,
    ["Preț", "Disponibilitate", "Avans", "Garanție", "Durată minimă contract"],
    "Rent Preț și condiții attributes must follow exact Închirieri > Proprietăți order"
  );

  const salePretCanonical = saleCatalog.attributes
    .filter((a) => a.sectionId === "sale_sec_pret_conditii")
    .sort((a, b) => a.defaultOrder - b.defaultOrder)
    .map((a) => a.label);
  assert.deepEqual(
    salePretCanonical,
    ["Preț", "TVA", "Disponibilitate"],
    "Sale Preț și condiții attributes must follow exact Vânzări > Proprietăți order"
  );

  // Moving rent_attr_oras (defaultOrder 10) into Round 2 must automatically place it between Utilare (7) and Anul construcției (12)
  const moveOrasToR2 = moveMatchingAttributeToRound("rent", validRentRules, {
    attributeId: "rent_attr_oras",
    targetSectionId: "rent_sec_imobil",
    targetRound: 2,
  });
  assert.equal(moveOrasToR2.moved, true);
  const aptRound2AfterOras = moveOrasToR2.rules
    .filter((r) => r.sectionId === "rent_sec_imobil" && r.round === 2)
    .map((r) => r.attributeId);
  assert.equal(
    aptRound2AfterOras.indexOf("rent_attr_utilare") < aptRound2AfterOras.indexOf("rent_attr_oras"),
    true,
    "Oraș must appear after Utilare in Round 2 (canonical Proprietăți order)"
  );
  assert.equal(
    aptRound2AfterOras.indexOf("rent_attr_oras") <
      aptRound2AfterOras.indexOf("rent_attr_an_constructie"),
    true,
    "Oraș must appear before Anul construcției in Round 2 (canonical Proprietăți order)"
  );

  // Moving rent_attr_etaje_bloc (defaultOrder 5) into Round 2 must automatically place it between Etaj (4) and Mobilare (6)
  const moveEtajeBlocToR2 = moveMatchingAttributeToRound("rent", moveOrasToR2.rules, {
    attributeId: "rent_attr_etaje_bloc",
    targetSectionId: "rent_sec_imobil",
    targetRound: 2,
  });
  assert.equal(moveEtajeBlocToR2.moved, true);
  const aptRound2AfterEtaje = moveEtajeBlocToR2.rules
    .filter((r) => r.sectionId === "rent_sec_imobil" && r.round === 2)
    .map((r) => r.attributeId);
  assert.equal(
    aptRound2AfterEtaje.indexOf("rent_attr_etaj") <
      aptRound2AfterEtaje.indexOf("rent_attr_etaje_bloc"),
    true,
    "Etaje bloc must appear after Etaj in Round 2"
  );
  assert.equal(
    aptRound2AfterEtaje.indexOf("rent_attr_etaje_bloc") <
      aptRound2AfterEtaje.indexOf("rent_attr_mobilare"),
    true,
    "Etaje bloc must appear before Mobilare in Round 2"
  );

  // Submitting scrambled manual intra-section orders to validator & persistence must snap back to canonical order
  const scrambledRules = validRentRules.map((rule, idx) => ({
    ...rule,
    order: 999 - idx,
  }));
  const validatedScrambled = validateMatchingConfigInput("rent", { attributes: scrambledRules });
  assert.equal(validatedScrambled.valid, true);
  const aptRound2Validated = validatedScrambled.rules
    .filter((r) => r.sectionId === "rent_sec_imobil" && r.round === 2)
    .map((r) => r.attributeId);
  assert.deepEqual(
    aptRound2Validated,
    [
      "rent_attr_categorie",
      "rent_attr_compartimentare",
      "rent_attr_numar_camere",
      "rent_attr_numar_bai",
      "rent_attr_etaj",
      "rent_attr_mobilare",
      "rent_attr_utilare",
      "rent_attr_an_constructie",
      "rent_attr_suprafata_utila",
      "rent_attr_suprafata_construita",
    ],
    "Validator must ignore manual intra-section ordering and enforce canonical Proprietăți order"
  );

  console.log("✓ Phase 4 section-locked drag-and-drop move invariants verified");
  console.log("✓ Phase 5 canonical Proprietăți intra-section ordering & persistence normalization verified");
  console.log("✓ Repository persistence, cross-scope isolation, and independent reset verified");
  console.log("ALL PHASE 2 + PHASE 4 + PHASE 5 MATCHING TESTS PASSED!");
}

run().catch((err) => {
  console.error("Phase 2 Matching tests failed:", err);
  process.exit(1);
});
