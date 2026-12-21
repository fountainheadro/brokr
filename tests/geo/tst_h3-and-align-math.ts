import assert from "node:assert/strict";
import {
  H3_BASE_RESOLUTION,
  createEmptyCityH3Bundle,
  type GeoPoiItem,
} from "../../src/core/geo/typ_h3-grid";
import {
  getBaseCellBoundary,
  getBrushCells,
  isValidBaseCell,
  latLngToBaseCell,
  resolveH3PinContext,
} from "../../src/core/geo/utl_h3-engine";
import {
  buildCoordinateGridSvg,
  computeAlignedImageBounds,
  latLngToMercatorPx,
  mercatorPxToLatLng,
  metersPerPixelAt,
  normalizeRotationDeg,
  solveAlignmentFromLandmarks,
  type LandmarkMatchPair,
  type OsmCanvasGeometry,
} from "../../server/maps/utl_geo-image-align-math";

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`✅ [PASS] ${name}`);
}

console.log("========================================================");
console.log("🗺️  GEO H3 RES 10 & AI MAP ALIGNMENT MATH TEST SUITE");
console.log("========================================================");

test("H3 base cell is strictly Resolution 10 with valid 6+ vertex boundary", () => {
  const cell = latLngToBaseCell(44.4355, 26.1025);
  assert.equal(isValidBaseCell(cell), true);
  assert.equal(H3_BASE_RESOLUTION, 10);
  const boundary = getBaseCellBoundary(cell);
  assert.ok(boundary.length >= 6);
});

test("Barrier-aware BFS stops radial expansion across water/barrier cells", () => {
  const bundle = createEmptyCityH3Bundle("București");
  const centerCell = latLngToBaseCell(44.4355, 26.1025);
  const ring1 = getBrushCells(centerCell, 1).filter((c) => c !== centerCell);
  assert.ok(ring1.length >= 6);

  // Surround the center cell completely with barrier cells
  for (const neighbor of ring1) {
    bundle.grid.cellFeatures[neighbor] = ["barrier"];
  }
  bundle.grid.zones.push({
    id: "z_unirii",
    name: "Piața Unirii",
    color: "#2563eb",
    microZones: [],
  });
  bundle.grid.cellZones[centerCell] = "z_unirii";

  // Place a POI 2 rings away (beyond the barrier wall)
  const ring2 = getBrushCells(centerCell, 2).find((c) => c !== centerCell && !ring1.includes(c))!;
  const farPoi: GeoPoiItem = {
    id: "poi_far",
    kind: "transport",
    category: "metrou",
    name: "Stație blocată de barieră",
    lat: 44.438,
    lng: 26.106,
    h3Index: ring2,
    lines: ["M2"],
    source: "manual",
  };
  bundle.pois.pois.push(farPoi);

  const resolved = resolveH3PinContext(44.4355, 26.1025, bundle.grid, bundle.pois);
  assert.equal(resolved.zoneName, "Piața Unirii");
  assert.equal(resolved.transportItems.metrou.length, 0, "Barrier ring must block expansion to ring 2");
  assert.equal(resolved.totalMatchedPois, 0);
});

test("Web Mercator projection round-trips Bucharest coordinates to <1e-6 deg", () => {
  const lat = 44.44721;
  const lng = 26.09684;
  const px = latLngToMercatorPx(lat, lng, 14);
  const back = mercatorPxToLatLng(px.x, px.y, 14);
  assert.ok(Math.abs(back.lat - lat) < 1e-6);
  assert.ok(Math.abs(back.lng - lng) < 1e-6);
});

test("2D Similarity RANSAC recovers exact center, widthMeters, and rotationDeg despite 2 wild outliers", () => {
  const tileZoom = 14;
  const trueLat = 44.442;
  const trueLng = 26.098;
  const trueWidthMeters = 2400;
  const trueRotDeg = 14.5;
  const aspectRatio = 1.5;

  const centerPx = latLngToMercatorPx(trueLat, trueLng, tileZoom);
  const mpp = metersPerPixelAt(trueLat, tileZoom);
  const trueScalePx = trueWidthMeters / mpp;

  const geom: OsmCanvasGeometry = {
    tileZoom,
    originPxX: centerPx.x - 500,
    originPxY: centerPx.y - 500,
    osmWidthPx: 1000,
    osmHeightPx: 1000,
  };

  const rad = (trueRotDeg * Math.PI) / 180;
  const a = trueScalePx * Math.cos(rad);
  const b = trueScalePx * Math.sin(rad);

  const sampleRefPts: Array<[number, number, string]> = [
    [150, 200, "Lacul Herăstrău NV"],
    [820, 180, "Piața Charles de Gaulle"],
    [200, 780, "Pod Basarab"],
    [840, 810, "Piața Romană"],
    [520, 480, "Piața Victoriei"],
  ];

  const landmarks: LandmarkMatchPair[] = sampleRefPts.map(([refX, refY, name]) => {
    const u = (refX - 500) / 1000;
    const v = (refY - 500) / (1000 * aspectRatio);
    const px = a * u - b * v + centerPx.x;
    const py = b * u + a * v + centerPx.y;
    return {
      name,
      featureType: "road_junction",
      refX,
      refY,
      osmX: ((px - geom.originPxX) / geom.osmWidthPx) * 1000,
      osmY: ((py - geom.originPxY) / geom.osmHeightPx) * 1000,
      confidence: 0.92,
    };
  });

  // Inject 2 grossly wrong outlier landmarks
  landmarks.push(
    { name: "Outlier 1", featureType: "park_corner", refX: 120, refY: 880, osmX: 910, osmY: 90, confidence: 0.85 },
    { name: "Outlier 2", featureType: "bridge", refX: 890, refY: 110, osmX: 80, osmY: 920, confidence: 0.8 }
  );

  const solved = solveAlignmentFromLandmarks(landmarks, aspectRatio, geom);
  assert.ok(solved, "Alignment must succeed");
  assert.equal(solved.inlierCount, 5, "Must reject both outliers cleanly");
  assert.ok(Math.abs(solved.centerLat - trueLat) < 0.0001, `centerLat drift: ${solved.centerLat}`);
  assert.ok(Math.abs(solved.centerLng - trueLng) < 0.0001, `centerLng drift: ${solved.centerLng}`);
  assert.ok(Math.abs(solved.widthMeters - trueWidthMeters) <= 5, `widthMeters drift: ${solved.widthMeters}`);
  assert.ok(Math.abs(solved.rotationDeg - trueRotDeg) <= 0.2, `rotationDeg drift: ${solved.rotationDeg}`);
  assert.ok(solved.residualMeters <= 5, `residualMeters should be ~0, got ${solved.residualMeters}`);

  const footprint = computeAlignedImageBounds(solved, aspectRatio, 0.2);
  assert.ok(footprint.north > trueLat && footprint.south < trueLat);
  assert.ok(footprint.east > trueLng && footprint.west < trueLng);
});

test("Rotation normalization and SVG coordinate grid generation produce valid outputs", () => {
  assert.equal(normalizeRotationDeg(190), -170);
  assert.equal(normalizeRotationDeg(-180), 180);
  const svg = buildCoordinateGridSvg(800, 600).toString("utf8");
  assert.ok(svg.includes("<svg") && svg.includes(">500</text>"));
});

console.log(`🎉 ALL ${passed} GEO & ALIGNMENT MATH TESTS PASSED!`);
