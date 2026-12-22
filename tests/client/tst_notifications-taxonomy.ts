import assert from "node:assert/strict";
import {
  NOTIFICATION_CATEGORIES,
  NOTIFICATION_CATEGORY_ORDER,
  NOTIFICATION_SUBTYPES,
  SYSTEM_NOTIFICATION_SUBTYPES,
  MANDATORY_CALENDAR_REMINDER_MINUTES,
  buildAcademyNewMaterialNotificationContent,
  buildCalendarCustomReminderContent,
  buildCalendarMandatoryReminderContent,
  buildContactModifiedNotificationContent,
  buildContractSignedNotificationContent,
  buildContractViewedNotificationContent,
  buildLeadAssignmentNotificationSpec,
  buildMatchingNotificationContent,
  createDefaultNotificationPreferences,
  getSubtypesForCategory,
  isCanonicalNotification,
  isNotificationEnabledInPreferences,
  normalizeNotificationPreferences,
  stripNotificationTagBrackets,
  tokenizeNotificationMessage,
} from "../../src/core/notifications/cfg_notifications";

interface TestResult {
  name: string;
  passed: boolean;
  error?: string;
}

const results: TestResult[] = [];

async function runTest(name: string, fn: () => Promise<void> | void) {
  try {
    await fn();
    results.push({ name, passed: true });
    console.log(`  PASS  ${name}`);
  } catch (err: any) {
    results.push({ name, passed: false, error: err?.message || String(err) });
    console.error(`  FAIL  ${name}: ${err?.message || err}`);
  }
}

async function main() {
  console.log("\n=== Canonical Notifications Taxonomy & Preferences Test Suite ===\n");

  await runTest("1. Contains exactly 8 canonical categories with main-menu icons and 23 subtypes", () => {
    assert.deepEqual(NOTIFICATION_CATEGORY_ORDER, [
      "sistem",
      "inchirieri",
      "vanzari",
      "matching",
      "calendar",
      "documente",
      "contacte",
      "academie",
    ]);
    assert.equal(NOTIFICATION_SUBTYPES.length, 23);
    assert.equal(SYSTEM_NOTIFICATION_SUBTYPES.length, 5);

    assert.equal(NOTIFICATION_CATEGORIES.inchirieri.iconName, "KeyRound");
    assert.equal(NOTIFICATION_CATEGORIES.vanzari.iconName, "Tag");
    assert.equal(NOTIFICATION_CATEGORIES.matching.iconName, "GitCompareArrows");
    assert.equal(NOTIFICATION_CATEGORIES.calendar.iconName, "Calendar");
    assert.equal(NOTIFICATION_CATEGORIES.documente.iconName, "FileSignature");
    assert.equal(NOTIFICATION_CATEGORIES.contacte.iconName, "Users");
    assert.equal(NOTIFICATION_CATEGORIES.academie.iconName, "GraduationCap");
    assert.equal(NOTIFICATION_CATEGORIES.sistem.iconName, "ShieldAlert");

    assert.equal(getSubtypesForCategory("sistem").length, 5);
    assert.equal(getSubtypesForCategory("inchirieri").length, 5);
    assert.equal(getSubtypesForCategory("vanzari").length, 5);
    assert.equal(getSubtypesForCategory("matching").length, 2);
    assert.equal(getSubtypesForCategory("calendar").length, 2);
    assert.equal(getSubtypesForCategory("documente").length, 2);
    assert.equal(getSubtypesForCategory("contacte").length, 1);
    assert.equal(getSubtypesForCategory("academie").length, 1);
    assert.equal(MANDATORY_CALENDAR_REMINDER_MINUTES, 60);
  });

  await runTest("2. Strict canonical filter excludes all legacy notification types", () => {
    assert.equal(isCanonicalNotification({ type: "platforma" }), false);
    assert.equal(isCanonicalNotification({ type: "agentie" }), false);
    assert.equal(isCanonicalNotification({ type: "activitati" }), false);
    assert.equal(isCanonicalNotification({ type: "inchirieri" }), false);
    assert.equal(
      isCanonicalNotification({ type: "inchirieri", subtype: "unknown_legacy" }),
      false
    );
    assert.equal(
      isCanonicalNotification({ type: "sistem", subtype: "sistem_mentenanta" }),
      true
    );
    assert.equal(
      isCanonicalNotification({ type: "academie", subtype: "academie_material_nou" }),
      true
    );
  });

  await runTest("3. Per-agent hierarchical preferences disable by muteAll, category, or subtype", () => {
    const prefs = createDefaultNotificationPreferences();
    const sample = { type: "inchirieri", subtype: "inchirieri_lead_locator" };
    assert.equal(isNotificationEnabledInPreferences(prefs, sample), true);

    prefs.subtypes.inchirieri_lead_locator = false;
    assert.equal(isNotificationEnabledInPreferences(prefs, sample), false);
    assert.equal(
      isNotificationEnabledInPreferences(prefs, {
        type: "inchirieri",
        subtype: "inchirieri_lead_chirias",
      }),
      true
    );

    prefs.subtypes.inchirieri_lead_locator = true;
    prefs.categories.inchirieri = false;
    assert.equal(isNotificationEnabledInPreferences(prefs, sample), false);

    prefs.categories.inchirieri = true;
    prefs.muteAll = true;
    assert.equal(isNotificationEnabledInPreferences(prefs, sample), false);

    const normalized = normalizeNotificationPreferences({
      muteAll: false,
      categories: { vanzari: false, bogus: false },
      subtypes: { matching_vanzari: false },
    });
    assert.equal(normalized.categories.vanzari, false);
    assert.equal(normalized.categories.inchirieri, true);
    assert.equal(normalized.subtypes.matching_vanzari, false);
    assert.equal(normalized.subtypes.matching_inchirieri, true);
  });

  await runTest("4. Builds exact Romanian messages for all 10 Închirieri & Vânzări assignment subtypes", () => {
    const base = {
      propertyId: "IL12",
      categoria: "Apartament",
      rooms: 2,
      zone: "Victoriei",
    };

    const r1 = buildLeadAssignmentNotificationSpec({
      ...base,
      transactionType: "Închiriere",
      entityKind: "lead",
      leadType: "Proprietar / Locator",
    });
    assert.equal(r1.subtype, "inchirieri_lead_locator");
    assert.equal(
      r1.message,
      "Lead locator: Un lead pentru un apartament [#IL12] de 2 camere din zona Victoriei a fost asignat ție."
    );

    const r2 = buildLeadAssignmentNotificationSpec({
      ...base,
      transactionType: "Închiriere",
      entityKind: "lead",
      leadType: "Chiriaș",
    });
    assert.equal(r2.subtype, "inchirieri_lead_chirias");
    assert.equal(
      r2.message,
      "Lead chiriaș: Un lead pentru un apartament [#IL12] de 2 camere din zona Victoriei a fost asignat ție."
    );

    const r3 = buildLeadAssignmentNotificationSpec({
      ...base,
      propertyId: "IC14",
      transactionType: "Închiriere",
      entityKind: "cerere",
      leadType: "Locator",
    });
    assert.equal(r3.subtype, "inchirieri_cerere_locator");
    assert.equal(
      r3.message,
      "Cerere locator: O cerere pentru un apartament [#IC14] de 2 camere din zona Victoriei tocmai ți-a fost alocată."
    );

    const r4 = buildLeadAssignmentNotificationSpec({
      ...base,
      propertyId: "IC15",
      transactionType: "Închiriere",
      entityKind: "cerere",
      leadType: "Chiriaș",
    });
    assert.equal(r4.subtype, "inchirieri_cerere_chirias");
    assert.equal(
      r4.message,
      "Cerere chiriaș: O cerere pentru un apartament [#IC15] de 2 camere din zona Victoriei tocmai ți-a fost alocată."
    );

    const r5 = buildLeadAssignmentNotificationSpec({
      ...base,
      propertyId: "IP18",
      transactionType: "Închiriere",
      entityKind: "property",
    });
    assert.equal(r5.subtype, "inchirieri_proprietate");
    assert.equal(
      r5.message,
      "Proprietate de închiriat: Un apartament [#IP18] de 2 camere din zona Victoriei tocmai ți-a fost alocată."
    );

    const v1 = buildLeadAssignmentNotificationSpec({
      ...base,
      propertyId: "VL21",
      transactionType: "Vânzare",
      entityKind: "lead",
      leadType: "Vânzător",
    });
    assert.equal(v1.subtype, "vanzari_lead_vanzator");
    assert.equal(
      v1.message,
      "Vânzări lead vânzător: Un lead pentru un apartament [#VL21] de 2 camere din zona Victoriei a fost asignat ție."
    );

    const v2 = buildLeadAssignmentNotificationSpec({
      ...base,
      propertyId: "VL22",
      transactionType: "Vânzare",
      entityKind: "lead",
      leadType: "Cumpărător",
    });
    assert.equal(v2.subtype, "vanzari_lead_cumparator");
    assert.equal(
      v2.message,
      "Vânzări lead cumpărător: Un lead pentru un apartament [#VL22] de 2 camere din zona Victoriei a fost asignat ție."
    );

    const v3 = buildLeadAssignmentNotificationSpec({
      ...base,
      propertyId: "VC23",
      transactionType: "Vânzare",
      entityKind: "cerere",
      leadType: "Vânzător",
    });
    assert.equal(v3.subtype, "vanzari_cerere_vanzator");
    assert.equal(
      v3.message,
      "Cerere vânzare: O cerere pentru un apartament [#VC23] de 2 camere din zona Victoriei tocmai ți-a fost alocată."
    );

    const v4 = buildLeadAssignmentNotificationSpec({
      ...base,
      propertyId: "VC24",
      transactionType: "Vânzare",
      entityKind: "cerere",
      leadType: "Cumpărător",
    });
    assert.equal(v4.subtype, "vanzari_cerere_cumparator");
    assert.equal(
      v4.message,
      "Cerere vânzare: O cerere pentru un apartament [#VC24] de 2 camere din zona Victoriei tocmai ți-a fost alocată."
    );

    const v5 = buildLeadAssignmentNotificationSpec({
      ...base,
      propertyId: "VP25",
      transactionType: "Vânzare",
      entityKind: "property",
    });
    assert.equal(v5.subtype, "vanzari_proprietate");
    assert.equal(
      v5.message,
      "Proprietate de vânzare: Un apartament [#VP25] de 2 camere din zona Victoriei tocmai ți-a fost alocată."
    );
  });

  await runTest("5. Builds exact Romanian messages for Matching, Calendar, Documente, Contacte, Academie", () => {
    const mRent = buildMatchingNotificationContent({
      scope: "rent",
      score: 88,
      cerereCode: "C10",
      propertyCode: "P55",
    });
    assert.equal(mRent.subtype, "matching_inchirieri");
    assert.equal(
      mRent.message,
      "Matching: Am identificat o nouă potrivire de 88% între cererea [#C10] și proprietatea [#P55]."
    );

    const mSale = buildMatchingNotificationContent({
      scope: "sale",
      score: 91.6,
      cerereCode: "#C11",
      propertyCode: "#P56",
    });
    assert.equal(mSale.subtype, "matching_vanzari");
    assert.equal(
      mSale.message,
      "Matching: Am identificat o nouă potrivire de 92% între cererea [#C11] și proprietatea [#P56]."
    );

    const calCustom = buildCalendarCustomReminderContent({
      activityType: "Vizionare",
      customMessage: "Mâine nu uita să suni înainte de vizionare proprietarul.",
    });
    assert.equal(calCustom.subtype, "calendar_reamintire_personalizata");
    assert.equal(
      calCustom.message,
      "Vizionare: Mâine nu uita să suni înainte de vizionare proprietarul."
    );

    const calMand = buildCalendarMandatoryReminderContent({
      activityType: "Vizionare",
      hour: "21:00",
      address: "Str. Nume, Nr. 38",
      ownerName: "Ion Popescu",
      ownerCode: "CO1",
      clientName: "Maria Ionescu",
      clientCode: "CO2",
      clientRoleLabel: "Chiriaș",
    });
    assert.equal(calMand.subtype, "calendar_reamintire_obligatorie");
    assert.equal(
      calMand.message,
      "Vizionare: Astăzi la ora 21:00 are loc vizionarea din Str. Nume, Nr. 38. Proprietar: Ion Popescu [#CO1]. Chiriaș: Maria Ionescu [#CO2]."
    );

    const docView = buildContractViewedNotificationContent({
      contractCode: "CTR-09",
      signerName: "Ion Popescu",
      signerCode: "CO1",
    });
    assert.equal(docView.subtype, "documente_vizualizare_contract");
    assert.equal(
      docView.message,
      "Vizualizare contract: Contractul [#CTR-09], tocmai a fost vizualizat de către Ion Popescu [#CO1]."
    );

    const docSign = buildContractSignedNotificationContent({
      contractCode: "CTR-09",
      signerName: "Ion Popescu",
      signerCode: "CO1",
    });
    assert.equal(docSign.subtype, "documente_semnare_contract");
    assert.equal(
      docSign.message,
      "Semnare contract: Contractul [#CTR-09], tocmai a fost semnat de către Ion Popescu [#CO1]."
    );

    const contactMod = buildContactModifiedNotificationContent({
      contactName: "Maria Ionescu",
      contactCode: "CO2",
    });
    assert.equal(contactMod.subtype, "contacte_modificat");
    assert.equal(
      contactMod.message,
      "Date contact: Datele lui Maria Ionescu [#CO2], contact adăugat inițial de tine au fost modificate."
    );

    const academy = buildAcademyNewMaterialNotificationContent({
      guideTitle: "Test nume document",
    });
    assert.equal(academy.subtype, "academie_material_nou");
    assert.equal(
      academy.message,
      'Academie: Un nou capitol a fost adăugat în ghidul "Test nume document".'
    );
  });

  await runTest("6. Tokenizes [#ID] tags cleanly for safe JSX rendering and strips brackets for native alerts", () => {
    const msg = "Matching: potrivire între [#C10] și [#P55] <script>alert(1)</script>.";
    const tokens = tokenizeNotificationMessage(msg);
    assert.deepEqual(tokens, [
      { type: "text", value: "Matching: potrivire între " },
      { type: "tag", value: "#C10" },
      { type: "text", value: " și " },
      { type: "tag", value: "#P55" },
      { type: "text", value: " <script>alert(1)</script>." },
    ]);
    assert.equal(
      stripNotificationTagBrackets("Contractul [#CTR-09] semnat de [#CO1]."),
      "Contractul #CTR-09 semnat de #CO1."
    );
  });

  const failed = results.filter((r) => !r.passed);
  console.log(`\nSummary: ${results.length - failed.length}/${results.length} tests passed.\n`);
  if (failed.length > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("Test runner crashed:", err);
  process.exit(1);
});
