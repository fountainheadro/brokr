import assert from "node:assert/strict";
import { computeDerivedPropertyAreas } from "../../server/svc_gemini";

function run() {
  console.log("=== Testing Gemini Area Derivation Rules (1.2x / 1.1x / utilaTotala) ===");

  // 1. Residential (Apartament & Casa/Vila) -> construita = utila * 1.2
  const apt = computeDerivedPropertyAreas({
    categoria: "Apartament",
    utila: "65 mp",
    balcoane: "10 mp",
  });
  assert.equal(apt.construita, "78");
  assert.equal(apt.utilaTotala, "75");

  const villa = computeDerivedPropertyAreas({
    categoria: "Casa/Vila",
    utila: "120,5",
    balcoane: "8",
    terase: "12.5",
  });
  assert.equal(villa.construita, "144.6");
  assert.equal(villa.utilaTotala, "141");

  // 2. Commercial / Office / Industrial / Land -> construita = utila * 1.1
  const office = computeDerivedPropertyAreas({
    categoria: "Spatiu Birou",
    utila: "100",
    terase: "20",
  });
  assert.equal(office.construita, "110");
  assert.equal(office.utilaTotala, "120");

  const retail = computeDerivedPropertyAreas({
    categoria: "Spatiu Comercial",
    utila: "80",
  });
  assert.equal(retail.construita, "88");
  assert.equal(retail.utilaTotala, undefined);

  // 3. Existing explicit values must never be overwritten
  const preserved = computeDerivedPropertyAreas({
    categoria: "Apartament",
    utila: "60",
    construita: "75",
    utilaTotala: "68",
    balcoane: "6",
  });
  assert.equal(preserved.construita, undefined);
  assert.equal(preserved.utilaTotala, undefined);

  // 4. Invalid / missing usable area returns empty object safely
  assert.deepEqual(computeDerivedPropertyAreas({ categoria: "Apartament", utila: "" }), {});
  assert.deepEqual(computeDerivedPropertyAreas({ categoria: "Apartament", utila: "0" }), {});
  assert.deepEqual(computeDerivedPropertyAreas({ categoria: "Apartament", utila: null }), {});

  console.log("=== ALL GEMINI AREA DERIVATION TESTS PASSED ===");
}

run();
