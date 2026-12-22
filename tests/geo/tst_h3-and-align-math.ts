import assert from "node:assert/strict";
import {
  H3_BASE_RESOLUTION,
  POI_SHARD_MAX_BYTES,
  POI_SHARD_MAX_ITEMS,
  createEmptyCityH3Bundle,
  estimateJsonByteSize,
  getAdminLayerData,
  type GeoPoiItem,
} from "../../src/core/geo/typ_h3-grid";
import {
  buildH3TestPinAreaSummary,
  computeBarrierAwareRingMap,
  getBaseCellBoundary,
  getBrushCells,
  isValidBaseCell,
  latLngToBaseCell,
  resolveH3PinContext,
} from "../../src/core/geo/utl_h3-engine";
import {
  sanitizePoisForWrite,
  splitPoisIntoShards,
} from "../../src/core/geo/svc_geo-grid-store";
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

test("Large park perimeterPoints match both Test Pin summary and CRM pin resolution near park edge", () => {
  const bundle = createEmptyCityH3Bundle("București");
  // Pin right next to the south edge of a large park whose center is ~1.6 km north
  const pinLat = 44.462;
  const pinLng = 26.085;
  const parkCenterLat = 44.4765;
  const parkCenterLng = 26.085;
  const parkEdgeLat = 44.4627; // ~78m north of pin
  const parkEdgeLng = 26.085;

  bundle.pois.pois.push({
    id: "osm_way_park_herastrau",
    h3Index: latLngToBaseCell(parkCenterLat, parkCenterLng),
    kind: "cartier",
    category: "relaxare",
    name: "Parcul Regele Mihai I",
    lat: parkCenterLat,
    lng: parkCenterLng,
    perimeterPoints: [
      { lat: parkEdgeLat, lng: parkEdgeLng },
      { lat: 44.485, lng: 26.085 },
    ],
    source: "osm",
  });

  const pinCell = latLngToBaseCell(pinLat, pinLng);
  const ringMap = computeBarrierAwareRingMap(pinCell, 6, {});
  const areaSummary = buildH3TestPinAreaSummary(pinLat, pinLng, bundle, ringMap);
  const relaxRow = areaSummary.poiRows.find((r) => r.id === "relaxare");
  assert.ok(relaxRow, "Relaxare row must exist");
  assert.equal(relaxRow!.count, 1, "Large park must match via perimeterPoints");
  assert.ok(relaxRow!.formattedText.includes("Parcul Regele Mihai I"));
  assert.ok(!relaxRow!.formattedText.includes("1.6km"), "Distance must use nearest perimeter point, not far center");

  const pinCtx = resolveH3PinContext(pinLat, pinLng, bundle.grid, bundle.pois);
  assert.equal(pinCtx.cartierItems.relaxare.length, 1);
  assert.ok(pinCtx.cartierItems.relaxare[0].distanceMeters < 150);
});

test("getBrushCells supports eraser radii up to k=18 and clamps out-of-range values", () => {
  const cell = latLngToBaseCell(44.4355, 26.1025);
  assert.equal(getBrushCells(cell, -5).length, 1, "Negative k clamps to 0 (1 cell)");
  assert.equal(getBrushCells(cell, 0).length, 1);
  assert.equal(getBrushCells(cell, 1).length, 7);
  assert.equal(getBrushCells(cell, 3).length, 37);
  assert.equal(getBrushCells(cell, 9).length, 271); // 1 + 3*9*10
  assert.equal(getBrushCells(cell, 18).length, 1027); // 1 + 3*18*19
  assert.equal(getBrushCells(cell, 99).length, 1027, "k > 18 clamps safely to 18");
});

test("getAdminLayerData resolves cartier from grid and extra layers from adminLayers", () => {
  const bundle = createEmptyCityH3Bundle("București");
  bundle.grid.zones.push({ id: "ca_1", name: "Floreasca", color: "#2563eb", microZones: [] });
  bundle.adminLayers.sector.zones.push({ id: "se_1", name: "Sector 1", color: "#7c3aed", microZones: [] });
  assert.equal(getAdminLayerData(bundle, "cartier").zones[0].name, "Floreasca");
  assert.equal(getAdminLayerData(bundle, "sector").zones[0].name, "Sector 1");
});

test("sanitizePoisForWrite & splitPoisIntoShards preserve >3,500 POIs within Firestore 1 MiB bounds", () => {
  const bundle = createEmptyCityH3Bundle("București");
  const baseLat = 44.43;
  const baseLng = 26.1;
  const syntheticPois: GeoPoiItem[] = Array.from({ length: 4200 }, (_, i) => ({
    id: `osm_node_${i}`,
    // Deliberately omit h3Index on every 10th POI to test automatic coordinate recovery
    h3Index: i % 10 === 0 ? "" : latLngToBaseCell(baseLat + (i % 50) * 0.0005, baseLng + Math.floor(i / 50) * 0.0005),
    kind: i % 3 === 0 ? "transport" : "cartier",
    category: i % 3 === 0 ? "autobuze" : "lacasuri_cult",
    name: `Punct Test #${i}`,
    lat: baseLat + (i % 50) * 0.0005,
    lng: baseLng + Math.floor(i / 50) * 0.0005,
    ...(i % 3 === 0 ? { lines: ["131", "335"] } : {}),
    ...(i === 1
      ? {
          perimeterPoints: Array.from({ length: 24 }, (_, j) => ({
            lat: baseLat + j * 0.0001,
            lng: baseLng + j * 0.0001,
          })),
        }
      : {}),
    source: "osm",
  }));

  bundle.pois.pois = syntheticPois;
  const sanitized = sanitizePoisForWrite(bundle.pois, "admin@brokr.ro");
  assert.equal(sanitized.pois.length, 4200, "Must retain all 4,200 POIs without 3,500 truncation");
  assert.equal(isValidBaseCell(sanitized.pois[0].h3Index), true, "Missing h3Index must be recomputed");
  assert.equal(sanitized.pois[1].perimeterPoints?.length, 16, "perimeterPoints must be clamped to 16");

  const shards = splitPoisIntoShards(sanitized.pois);
  assert.ok(shards.length >= 5, `Expected >= 5 shards for 4,200 POIs, got ${shards.length}`);
  assert.equal(
    shards.reduce((sum, s) => sum + s.length, 0),
    4200,
    "Sharding must preserve 100% of POIs with zero drops"
  );
  for (const shard of shards) {
    assert.ok(shard.length <= POI_SHARD_MAX_ITEMS, `Shard exceeded max items: ${shard.length}`);
    const bytes = estimateJsonByteSize(shard);
    assert.ok(bytes <= POI_SHARD_MAX_BYTES + 1024, `Shard exceeded safe byte cap: ${bytes}`);
  }
});

console.log(`🎉 ALL ${passed} GEO & ALIGNMENT MATH TESTS PASSED!`);
