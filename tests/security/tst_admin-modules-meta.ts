/**
 * Automated verification suite for Agency Admin Module metadata:
 * - Permanent per-package module IDs (MB1.. for Basic, MP1.. for Pro, ME1.. for Expert)
 * - Origin package tier resolution
 * - Module-specific limit section definitions (Leads/Cereri/Proprietăți scoped strictly to vertical modules)
 */
import assert from "node:assert/strict";
import { PRIMARY_SELLABLE_MODULE_IDS } from "../../src/core/subscription/cfg_modules";
import {
  getModuleCode,
  getModuleLimitSections,
  getModuleOriginPackage,
} from "../../src/ui/organisms/agency/cfg_admin-modules-meta";

function run() {
  let passed = 0;
  const check = (name: string, fn: () => void) => {
    fn();
    passed += 1;
    console.log(`✅ [PASS] ${name}`);
  };

  check("Basic package modules receive MB1..MB5 codes", () => {
    assert.equal(getModuleCode("mod_contacts"), "MB1");
    assert.equal(getModuleCode("mod_rentals"), "MB2");
    assert.equal(getModuleCode("mod_sales"), "MB3");
    assert.equal(getModuleCode("mod_documents"), "MB4");
    assert.equal(getModuleCode("mod_calendar"), "MB5");
  });

  check("Pro package modules receive MP1..MP2 codes", () => {
    assert.equal(getModuleCode("mod_knowledge_base"), "MP1");
    assert.equal(getModuleCode("mod_public_share"), "MP2");
  });

  check("Expert package modules receive ME1..ME6 codes", () => {
    assert.equal(getModuleCode("mod_internal_chat"), "ME1");
    assert.equal(getModuleCode("mod_matching"), "ME2");
    assert.equal(getModuleCode("mod_agency_website"), "ME3");
    assert.equal(getModuleCode("mod_ai_extraction"), "ME4");
    assert.equal(getModuleCode("mod_ai_voice"), "ME5");
    assert.equal(getModuleCode("mod_ai_assistant"), "ME6");
  });

  check("Every sellable module has a unique per-package code matching its origin package prefix", () => {
    const seenCodes = new Set<string>();
    const prefixByPkg = { Basic: "MB", Pro: "MP", Expert: "ME" } as const;
    for (const id of PRIMARY_SELLABLE_MODULE_IDS) {
      const pkg = getModuleOriginPackage(id);
      const code = getModuleCode(id);
      assert.ok(code.startsWith(prefixByPkg[pkg]), `Expected ${code} to start with ${prefixByPkg[pkg]}`);
      assert.ok(!seenCodes.has(code), `Duplicate module code detected: ${code}`);
      seenCodes.add(code);
    }
    assert.equal(seenCodes.size, PRIMARY_SELLABLE_MODULE_IDS.length);
  });

  check("Leads, Cereri, and Proprietăți limit sections appear ONLY on Închirieri and Vânzări", () => {
    for (const id of PRIMARY_SELLABLE_MODULE_IDS) {
      const sections = getModuleLimitSections(id);
      const keys = sections.map((s) => s.key);
      assert.equal(new Set(keys).size, keys.length, `Duplicate section key on ${id}`);
      if (id === "mod_rentals" || id === "mod_sales") {
        assert.deepEqual(keys, ["leads", "cereri", "proprietati"]);
      } else {
        assert.ok(!keys.includes("leads"), `Unexpected leads section on ${id}`);
        assert.ok(!keys.includes("cereri"), `Unexpected cereri section on ${id}`);
        assert.ok(!keys.includes("proprietati"), `Unexpected proprietati section on ${id}`);
        assert.ok(sections.length >= 1, `Expected at least 1 tailored limit section on ${id}`);
      }
    }
  });

  console.log(`\n🎉 ALL ${passed} ADMIN MODULE METADATA TESTS PASSED!`);
}

run();
