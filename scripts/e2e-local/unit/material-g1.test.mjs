import { test } from "node:test";
import assert from "node:assert/strict";
import { BufferAttribute, LinearMipmapLinearFilter, Matrix4, NoColorSpace, PlaneGeometry, BoxGeometry, Vector2, REVISION } from "three";
import { METAL_F0 } from "../../../src/features/finishes/metalReflectance.ts";
import { gamutMapOklab, hexToLinear, interpolateColour, linearToHex, linearToOklab, oklabToLinear, srgbToLinear, linearToSrgb } from "../../../src/features/editor/lib/materials/colour.ts";
import { compileMaterial } from "../../../src/features/editor/lib/materials/compileMaterial.ts";
import { radialBrushPeriod, radialTexturePeriod } from "../../../src/features/editor/lib/materials/radialBrush.ts";
import { acquireField, generateField, generatePatinaIslandField, periodicPatinaIsland, periodicWarpedPatinaNoise } from "../../../src/features/editor/lib/materials/fieldTexture.ts";
import { prepareMaterialSurface } from "../../../src/features/editor/lib/materials/surfaceFrame.ts";
import { applyCustom, isParameterActive, materialAssignmentSchema, materialRecipeSchema } from "../../../src/features/editor/lib/materials/recipe.ts";
import { supportsCalibrationParameter } from "../../../src/features/editor/pages/calibrationMapping.ts";

const recipe = {
  schemaVersion: 1, baseColour: "#805039", secondaryColour: "#23130F", tone: 0,
  metalness: 1, roughness: 0.4, anisotropy: 0.75, brushMode: "circular", brushAngle: 0,
  brushOrigin: [0, 0], groovePitch: 0.08, grooveDepth: 0.003, grainSize: 0.12,
  grainStrength: 0.2, oxideCoverage: 0.2, oxideOrigin: [0, 0], patinaSpread: 0.3,
  patinaMask: "edge", clearcoat: 0, coatRoughness: 0.15, seed: 31,
};

function originalFieldHash(x, y, seed) {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return (n ^ (n >>> 16)) >>> 0;
}

test("G1 colour conversions preserve neutral, endpoints and linear copper F0", () => {
  assert.ok(Math.abs(srgbToLinear(0.5) - 0.21404114048) < 1e-10);
  assert.ok(Math.abs(linearToSrgb(srgbToLinear(0.04045)) - 0.04045) < 1e-6);
  for (const hex of ["#805039", "#FA5622", "#000000", "#ffffff", "#FF0000", "#00FF00", "#0000FF"]) {
    const linear = hexToLinear(hex);
    assert.equal(linearToHex(linear), hex.toLowerCase());
    oklabToLinear(linearToOklab(linear)).forEach((v, i) => assert.ok(Math.abs(v - linear[i]) < 4e-7));
  }
  const mapped = gamutMapOklab([0.6, 0.9, -0.8]);
  assert.ok(mapped.every((channel) => channel >= 0 && channel <= 1));
  const [lightness, a, b] = linearToOklab(mapped);
  assert.ok(Math.abs(lightness - 0.6) < 1e-6);
  assert.ok(Math.abs(a / b - 0.9 / -0.8) < 1e-5);
  assert.equal(interpolateColour("#000000", "#ffffff", 0.5), "#636363");
  assert.equal(interpolateColour("#00FF00", "#FF0000", 0), "#00FF00");
  assert.throws(() => interpolateColour("invalid", "#FF0000", 1));
  assert.deepEqual(METAL_F0.copper, [0.955, 0.638, 0.538]);
  assert.equal(linearToHex(METAL_F0.copper), "#fad1c2");
});

test("G1 recipe and identity safely validate unknown input and preserve provenance", () => {
  const standard = { kind: "standard", finishId: "preset-id", cycCode: "CYC-0031", recipe };
  assert.equal(materialRecipeSchema.parse(recipe).schemaVersion, 1);
  assert.equal(materialRecipeSchema.parse(recipe).patinaBoundaryRoughness, 0, "organic edge breakup defaults off to preserve existing recipes");
  assert.equal(materialRecipeSchema.parse(recipe).microRoughness, 0, "older schema v1 recipes default the new renderer input to off");
  assert.equal(materialRecipeSchema.parse(recipe).patinaDetail, 0, "older schema v1 recipes default new oxidation detail off");
  assert.equal(materialRecipeSchema.parse(recipe).patinaMorphology, 0, "older schema v1 recipes default the added patina morphology field off");
  assert.equal(materialRecipeSchema.parse(recipe).patinaMode, "linearBlend", "older schema v1 recipes retain legacy oxidation mixing");
  assert.equal(materialRecipeSchema.parse(recipe).patinaFieldModel, "legacy", "older recipes keep the original packed oxidation channel unless explicitly migrated");
  for (const invalid of [null, {}, { schemaVersion: 2 }, { brushOrigin: null }, { brushOrigin: [1, 2, 3] },
    { oxideOrigin: [Infinity, 0] }, { baseColour: "#abc" }, { seed: 0.1 }, { seed: 4294967296 },
    { grooveDepth: 0.11 }, { grainSize: "0.08" }, { roughness: NaN }, { patinaBoundaryRoughness: 1.01 }, { textureUrl: "foo" }]) {
    const candidate = invalid && Object.keys(invalid).length ? { ...recipe, ...invalid } : invalid;
    assert.equal(materialRecipeSchema.safeParse(candidate).success, false);
  }
  const custom = applyCustom(standard, recipe);
  assert.equal(custom.kind, "custom");
  assert.equal(custom.sourcePresetId, "preset-id");
  assert.equal("cycCode" in custom, false);
  assert.notEqual(custom.recipe.brushOrigin, recipe.brushOrigin);
  assert.equal(applyCustom(custom, recipe).sourcePresetId, "preset-id");
  assert.equal(materialAssignmentSchema.safeParse({ ...custom, cycCode: "CYC-0031" }).success, false);
  assert.equal(isParameterActive("brushAngle", recipe), false);
  assert.equal(isParameterActive("anisotropy", { ...recipe, brushMode: "off" }), false);
  assert.equal(isParameterActive("grainSize", { ...recipe, brushMode: "radial", grainStrength: 0, microRoughness: 0.05 }), true, "radial micro-roughness binds grain size even when geometric grain strength is off");
  assert.equal(isParameterActive("coatRoughness", recipe), false);
  const organicSoft = { ...recipe, patinaMode: "softCoverage", patinaFieldModel: "organic" };
  assert.equal(isParameterActive("patinaBoundaryRoughness", organicSoft), true);
  assert.equal(isParameterActive("patinaBoundaryRoughness", { ...organicSoft, patinaMode: "linearBlend" }), false);
  assert.equal(isParameterActive("patinaBoundaryRoughness", { ...organicSoft, patinaFieldModel: "legacy" }), false);
  assert.equal(isParameterActive("patinaBoundaryRoughness", { ...organicSoft, oxideCoverage: 0 }), false);
  for (const mapping of ["planar", "radial", "cylinder", "volume"]) assert.equal(supportsCalibrationParameter("patinaBoundaryRoughness", mapping), true);
  assert.equal(supportsCalibrationParameter("patinaBoundaryRoughness", "fallback"), false);
});

test("G1 surfaces retain UVs, scale in mm and reject nonplanar or rear surfaces", () => {
  const geometry = new PlaneGeometry(10, 6);
  const authoredUv = [1, 0, 1, 1, 0, 0, 0, 1];
  geometry.setAttribute("uv", new BufferAttribute(new Float32Array(authoredUv), 2));
  const matrix = new Matrix4().makeScale(3, 2, 1).setPosition(2, -1, 5);
  const surface = prepareMaterialSurface(geometry, matrix, 5);
  assert.deepEqual(surface.halfSizeMm.toArray(), [15, 6]);
  assert.deepEqual(surface.centreMm.toArray(), [2, -1]);
  assert.deepEqual(Array.from(surface.geometry.getAttribute("g1SurfaceMm").array), [-13, 5, 17, 5, -13, -7, 17, -7]);
  assert.deepEqual(Array.from(surface.geometry.getAttribute("uv").array), authoredUv);
  assert.equal(geometry.hasAttribute("g1SurfaceMm"), false);
  const box = new BoxGeometry(10, 6, 1);
  assert.equal(prepareMaterialSurface(box, new Matrix4(), 0.5), null);
  assert.equal(prepareMaterialSurface(geometry, new Matrix4(), 1), null);
  assert.equal(prepareMaterialSurface(geometry, new Matrix4().makeRotationX(Math.PI), 0), null);
  surface.geometry.dispose();
  geometry.dispose();
  box.dispose();
});

test("radial brush mode keeps the seam whole-period and filters the singular centre", () => {
  const surface = { halfSizeMm: new Vector2(15, 15), centreMm: new Vector2() };
  const radial = compileMaterial({ ...recipe, brushMode: "radial" }, surface, "radial");
  const shader = {
    uniforms: {},
    vertexShader: "#include <common>\n#include <begin_vertex>",
    fragmentShader: ["common", "color_fragment", "roughnessmap_fragment", "metalnessmap_fragment",
      "normal_fragment_begin", "normal_fragment_maps", "lights_physical_fragment", "lights_fragment_begin", "lights_fragment_maps"].map(chunk => `#include <${chunk}>`).join("\n"),
  };
  radial.onBeforeCompile(shader);
  assert.equal(shader.uniforms.g1Mode.value, 3, "the renderer receives the distinct radial-line mode");
  assert.equal(shader.uniforms.g1RadialCycles.value, 1178, "the 30 mm disc resolves to an integer number of radial periods");
  assert.match(shader.fragmentShader, /float g1RadialAngle = atan\(g1AngleVector\.y, g1AngleVector\.x\);[\s\S]*float g1RadialPhase = g1RadialAngle \* g1RadialCycles/, "radial rays repeat around the complete angular domain with a safe centre vector");
  assert.match(shader.fragmentShader, /g1RadialCyclesPerPixel = fwidth\(g1RadialPhase\) \/ 6\.28318530718/, "radial grooves use derivative filtering");
  assert.match(shader.fragmentShader, /g1RadialCentre = smoothstep\(max\(g1Pixel, 0\.0001\), max\(g1Pixel \* 2\.0, 0\.0002\), g1Radius\)/, "the angular singularity fades over the pixel footprint");
  assert.match(shader.fragmentShader, /g1Direction, g1Tangent, g1RadialBrush/, "anisotropy follows the circumferential axis across radial lines");
  assert.equal(shader.uniforms.g1RadialGrainCellCount.value, 768, "radial grain uses six whole 128-texel tiles at the 15 mm fixture radius");
  assert.match(shader.fragmentShader, /g1RadialAngle \/ 6\.28318530718 \* g1RadialGrainCellCount/, "the procedural grain repeats seamlessly around the radial seam");
  assert.match(shader.fragmentShader, /g1Radius \/ \(g1GrainSize \* 4\.0\)/, "the radial microtexture has a directional radial-to-tangential scale");
  radial.dispose();
  const period = radialBrushPeriod(14.5, 0.08);
  assert.equal(period.cycles, 1139);
  assert.ok(Math.abs(period.effectivePitchMm - (2 * Math.PI * 14.5 / 1139)) < 1e-12);
  assert.throws(() => radialBrushPeriod(0, 0.08), /radius must be positive/);
  const grain = radialTexturePeriod(14.5, 0.12);
  assert.equal(grain.angularCells % 128, 0, "angular grain tiles close the seam");
  assert.equal(grain.tileCount, 6);
  assert.ok(Math.abs(grain.effectiveCellMm - (2 * Math.PI * 14.5 / 768)) < 1e-12);
  assert.throws(() => radialTexturePeriod(14.5, 0), /cell must be positive/);
});

test("radial subpixel groove variance transfers only filtered slope energy into the r162 across-groove GGX width", () => {
  const surface = { halfSizeMm: new Vector2(15, 15), centreMm: new Vector2() };
  const makeShader = () => ({
    uniforms: {},
    vertexShader: "#include <common>\n#include <begin_vertex>",
    fragmentShader: ["common", "color_fragment", "roughnessmap_fragment", "metalnessmap_fragment",
      "normal_fragment_begin", "normal_fragment_maps", "lights_physical_fragment", "lights_fragment_begin", "lights_fragment_maps"].map(chunk => `#include <${chunk}>`).join("\n"),
  });
  const radial = compileMaterial({ ...recipe, brushMode: "radial", groovePitch: 0.08, grooveDepth: 0.003 }, surface, "radial");
  const radialShader = makeShader();
  radial.onBeforeCompile(radialShader);
  assert.equal(radialShader.uniforms.g1Pitch.value, 0.08, "the physical pitch remains unchanged");
  assert.equal(radialShader.uniforms.g1Depth.value, 0.003, "the physical depth remains unchanged");
  assert.match(radialShader.fragmentShader, /g1UnresolvedRadialSlopeVariance = pow2\(g1RadialSlopeAmplitude\) \* 0\.5[\s\S]*1\.0 - pow2\(g1Filter\)[\s\S]*pow2\(g1CentreWeight\) \* g1RadialBrush/);
  assert.match(radialShader.fragmentShader, /if \(g1UnresolvedRadialSlopeVariance > 0\.0\) \{[\s\S]*material\.alphaT = min/,
    "zero-variance resolved, centre-faded and non-radial paths skip the material-width update exactly");
  assert.match(radialShader.fragmentShader, /material\.alphaT = min\(1\.0, sqrt\(pow2\(material\.alphaT\) \+ g1UnresolvedRadialSlopeVariance\)\)/);
  assert.match(radialShader.fragmentShader, /g1RadialIblRoughnessScale = pow\(material\.alphaT \/ max\(g1BaseAlphaT, 0\.0001\), 0\.25\)/);
  assert.match(radialShader.fragmentShader, /#include <lights_fragment_begin>[\s\S]*material\.roughness = min\(1\.0, material\.roughness \* g1RadialIblRoughnessScale\)[\s\S]*#include <lights_fragment_maps>/,
    "the existing scalar IBL handoff remains gated by the zero-variance branch");
  assert.match(radialShader.fragmentShader, /float g1Slope = step\(0\.5, g1Mode\) \* g1CentreWeight \* g1Filter/,
    "the resolved physical-normal path remains filtered exactly as before");

  const smoothstep = (edge0, edge1, value) => {
    const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)));
    return t * t * (3 - 2 * t);
  };
  const unresolvedFraction = cyclesPerPixel => {
    const grooveFilter = 1 - smoothstep(0.3, 0.5, cyclesPerPixel);
    return Math.max(0, 1 - grooveFilter * grooveFilter);
  };
  assert.equal(unresolvedFraction(0.1), 0, "resolved grooves add no BRDF width");
  assert.ok(unresolvedFraction(0.4) > 0 && unresolvedFraction(0.4) < 1, "the filter transition transfers only its removed slope energy");
  assert.equal(unresolvedFraction(0.6), 1, "fully filtered grooves transfer their full sinusoidal slope variance");
  radial.dispose();

  for (const brushMode of ["linear", "off"]) {
    const plain = compileMaterial({ ...recipe, brushMode }, surface, "radial");
    const plainShader = makeShader();
    plain.onBeforeCompile(plainShader);
    assert.equal(plainShader.uniforms.g1Mode.value, brushMode === "off" ? 0 : 1);
    assert.match(plainShader.fragmentShader, /step\(2\.5, g1Mode\)/, "the transfer is radial-mode gated");
    assert.match(plainShader.fragmentShader, /pow2\(g1CentreWeight\) \* g1RadialBrush/,
      "linear and off modes have exactly zero radial contribution");
    plain.dispose();
  }
});

test("G1 packed fields are deterministic and dispose once after the last compiled material", async () => {
  assert.equal(REVISION, "162");
  assert.deepEqual(generateField(31), generateField(31));
  assert.notDeepEqual(generateField(31), generateField(32));
  const channels = generateField(31);
  assert.ok(new Set(Array.from(channels).filter((_, index) => index % 4 === 3)).size > 32, "alpha stores a deterministic multiscale morphology field");
  assert.deepEqual(generatePatinaIslandField(31), generatePatinaIslandField(31));
  assert.notDeepEqual(generatePatinaIslandField(31), generatePatinaIslandField(32));
  for (const [x, y] of [[0, 0], [23.25, 64.5], [127.75, 127]]) {
    assert.ok(Math.abs(periodicPatinaIsland(x, y, 41) - periodicPatinaIsland(x + 128, y, 41)) < 1e-12);
    assert.ok(Math.abs(periodicPatinaIsland(x, y, 41) - periodicPatinaIsland(x, y + 128, 41)) < 1e-12);
  }
  for (const [x, y] of [[0, 0], [23.25, 64.5], [127.75, 127]]) {
    assert.ok(Math.abs(periodicWarpedPatinaNoise(x, y, 41) - periodicWarpedPatinaNoise(x + 128, y, 41)) < 1e-12);
    assert.ok(Math.abs(periodicWarpedPatinaNoise(x, y, 41) - periodicWarpedPatinaNoise(x, y + 128, 41)) < 1e-12);
  }
  assert.throws(() => periodicWarpedPatinaNoise(Number.NaN, 0, 1), /coordinates must be finite/i);
  const field = generateField(31);
  let oxideWrapDelta = 0;
  for (let y = 0; y < 128; y += 1) {
    oxideWrapDelta = Math.max(oxideWrapDelta, Math.abs(field[(y * 128) * 4 + 2] - field[(y * 128 + 127) * 4 + 2]));
  }
  assert.ok(oxideWrapDelta <= 5, `organic patina should remain continuous at the texture seam (max ${oxideWrapDelta})`);
  assert.ok(new Set(Array.from({ length: 128 * 128 }, (_, index) => field[index * 4 + 1])).size > 100, "legacy oxidation channel remains varied");
  assert.ok(new Set(Array.from({ length: 128 * 128 }, (_, index) => field[index * 4 + 2])).size > 100, "organic broad patina channel retains variation");
  assert.notDeepEqual(Array.from({ length: 128 * 128 }, (_, index) => field[index * 4 + 1]), Array.from({ length: 128 * 128 }, (_, index) => field[index * 4 + 2]));
  for (let y = 0; y < 128; y += 1) for (let x = 0; x < 128; x += 1) {
    assert.equal(field[(y * 128 + x) * 4 + 1], originalFieldHash(x, y, 32) >>> 24, "legacy G channel stays byte-identical to its original seeded hash");
  }
  const surface = { halfSizeMm: new Vector2(15, 9), centreMm: new Vector2() };
  const first = compileMaterial(recipe, surface);
  assert.match(first.customProgramCacheKey(), /linearBlend/);
  const second = compileMaterial({ ...recipe, brushOrigin: [6, 4] }, surface);
  const backing = acquireField(recipe.seed, true);
  let disposed = 0;
  let islandDisposed = 0;
  backing.texture.addEventListener("dispose", () => disposed++);
  backing.islandTexture.addEventListener("dispose", () => islandDisposed++);
  assert.equal(backing.texture.colorSpace, NoColorSpace);
  assert.equal(backing.texture.minFilter, LinearMipmapLinearFilter);
  assert.equal(backing.texture.generateMipmaps, true);
  assert.deepEqual(first.color.toArray(), hexToLinear(recipe.baseColour));
  const vertexShader = "#include <common>\n#include <begin_vertex>";
  const fragmentShader = ["common", "color_fragment", "roughnessmap_fragment", "metalnessmap_fragment",
    "normal_fragment_begin", "normal_fragment_maps", "lights_physical_fragment", "lights_fragment_begin", "lights_fragment_maps"].map((chunk) => `#include <${chunk}>`).join("\n");
  const shader = () => ({ uniforms: {}, vertexShader, fragmentShader });
  const a = shader();
  const b = shader();
  first.onBeforeCompile(a);
  second.onBeforeCompile(b);
  assert.equal(a.uniforms.g1Field.value, backing.texture);
  assert.equal(a.uniforms.g1IslandField.value, a.uniforms.g1Field.value, "legacy materials bind the existing field as the unused island sampler and allocate no auxiliary map");
  assert.equal(a.uniforms.g1Field.value, b.uniforms.g1Field.value);
  assert.deepEqual(a.uniforms.g1OxideOrigin.value, b.uniforms.g1OxideOrigin.value);
  assert.notDeepEqual(a.uniforms.g1BrushOrigin.value, b.uniforms.g1BrushOrigin.value);
  assert.match(a.fragmentShader, /0.5 \* g1Depth/);
  assert.match(a.fragmentShader, /fwidth\(g1Distance\)/);
  assert.match(a.fragmentShader, /material\.alphaT/);
  assert.match(a.fragmentShader, /g1Mix = g1Coverage \* g1PatinaField/);
  assert.match(a.fragmentShader, /material\.roughness = clamp\(material\.roughness \+ \(g1RoughnessGrain - 0\.5\) \* g1MicroRoughness/);
  assert.match(a.fragmentShader, /g1MicroMm = vec2\(dot\(g1MicroDelta, g1Along\) \* 0\.125, dot\(g1MicroDelta, g1Across\)\)/);
  assert.equal(a.uniforms.g1MicroRoughness.value, 0);
  assert.equal(a.uniforms.g1PatinaFieldModel.value, 0, "older recipes compile through the original oxide channel");
  assert.equal(a.uniforms.g1Morphology.value, 0, "the additive morphology input defaults to the compatibility appearance");
  backing.release();
  first.dispose();
  first.dispose();
  assert.equal(disposed, 0);
  second.dispose();
  const softPatina = compileMaterial({ ...recipe, patinaMode: "softCoverage" }, surface);
  assert.match(softPatina.customProgramCacheKey(), /softCoverage/);
  const softShader = shader();
  softPatina.onBeforeCompile(softShader);
  assert.match(softShader.fragmentShader, /g1PatinaThreshold = g1Threshold/);
  assert.match(softShader.fragmentShader, /g1PatinaFilter = max\(g1BoundarySoftness, fwidth\(g1PatinaField\)\)/);
  assert.equal(softShader.uniforms.g1BoundarySoftness.value, 0.1, "default preserves the previous soft-coverage filter width");
  assert.match(softShader.fragmentShader, /g1Mix = g1Coverage > 0\.0 \? g1MaterialBlend \* smoothstep\(g1PatinaThreshold - g1PatinaFilter, g1PatinaThreshold \+ g1PatinaFilter, g1PatinaField\) : 0\.0/);
  assert.equal(softShader.uniforms.g1MaterialBlend.value, 0.5, "default preserves the previous maximum oxide material contribution");
  assert.equal(softShader.uniforms.g1BoundaryRoughness.value, 0, "zero edge breakup preserves the existing material appearance");
  assert.ok(softShader.uniforms.g1Threshold.value >= 0 && softShader.uniforms.g1Threshold.value <= 1);
  softPatina.dispose();
  const sharperBoundary = compileMaterial({ ...recipe, patinaMode: "softCoverage", patinaBoundarySoftness: 0.025 }, surface);
  const sharperShader = shader();
  sharperBoundary.onBeforeCompile(sharperShader);
  assert.equal(sharperShader.uniforms.g1BoundarySoftness.value, 0.025);
  sharperBoundary.dispose();
  const strongerOxide = compileMaterial({ ...recipe, patinaMode: "softCoverage", patinaMaterialBlend: 0.85 }, surface);
  const strongerShader = shader();
  strongerOxide.onBeforeCompile(strongerShader);
  assert.equal(strongerShader.uniforms.g1MaterialBlend.value, 0.85);
  strongerOxide.dispose();
  const morphologyPatina = compileMaterial({ ...recipe, patinaMode: "softCoverage", patinaFieldModel: "organic", patinaMorphology: 0.75 }, surface, "radial");
  const morphologyShader = shader();
  morphologyPatina.onBeforeCompile(morphologyShader);
  assert.equal(morphologyShader.uniforms.g1Morphology.value, 0.75);
  assert.equal(morphologyShader.uniforms.g1PatinaFieldModel.value, 1, "the Lab morphology selection uses the organic packed channels");
  assert.match(morphologyShader.fragmentShader, /mix\(g1SmoothPatch, g1MorphologyField, g1Morphology\)/);
  morphologyPatina.dispose();
  const roughBoundary = compileMaterial({ ...recipe, patinaMode: "softCoverage", patinaFieldModel: "organic", patinaBoundaryRoughness: 0.65 }, surface, "radial");
  const roughBoundaryShader = shader();
  roughBoundary.onBeforeCompile(roughBoundaryShader);
  assert.equal(roughBoundaryShader.uniforms.g1BoundaryRoughness.value, 0.65);
  assert.match(roughBoundaryShader.fragmentShader, /g1BoundaryBand = 1\.0 - smoothstep\(0\.06, 0\.24, abs\(g1Patch - g1Threshold\)\);[\s\S]*g1Patch = clamp\(g1Patch \+ \(g1EdgeNoise - 0\.5\) \* 0\.18 \* g1BoundaryRoughness \* g1BoundaryBand/);
  const expectedBoundaryField = acquireField(recipe.seed);
  assert.equal(roughBoundaryShader.uniforms.g1Threshold.value, expectedBoundaryField.patinaThreshold(0.2, 0, 0, "organic", 1, 0.65));
  expectedBoundaryField.release();
  roughBoundary.dispose();
  const volumeBoundary = compileMaterial({ ...recipe, patinaMode: "softCoverage", patinaFieldModel: "organic", patinaBoundaryRoughness: 0.65 }, surface, "volume");
  const volumeBoundaryShader = shader();
  volumeBoundary.onBeforeCompile(volumeBoundaryShader);
  assert.equal(volumeBoundaryShader.uniforms.r5BoundaryRoughness.value, 0.65);
  assert.match(volumeBoundaryShader.fragmentShader, /r5BoundaryBand = 1\.0 - smoothstep\(0\.06, 0\.24, abs\(r5Patch - r5Threshold\)\);[\s\S]*r5Patch = clamp\(r5Patch \+ \(r5EdgeNoise - 0\.5\) \* 0\.18 \* r5BoundaryRoughness \* r5BoundaryBand/);
  volumeBoundary.dispose();
  const islandsPatina = compileMaterial({ ...recipe, patinaMode: "softCoverage", patinaFieldModel: "islands" }, surface, "radial");
  const islandsShader = shader();
  islandsPatina.onBeforeCompile(islandsShader);
  assert.equal(islandsShader.uniforms.g1PatinaFieldModel.value, 2);
  assert.match(islandsShader.fragmentShader, /texture2D\(g1IslandField, g1MorphologyUv\)\.r/);
  islandsPatina.dispose();
  const replacement = acquireField(recipe.seed);
  await Promise.resolve();
  assert.equal(replacement.texture, backing.texture);
  assert.equal(disposed, 0);
  replacement.release();
  await Promise.resolve();
  assert.equal(disposed, 1);
  assert.equal(islandDisposed, 1, "the auxiliary island texture is disposed with its shared field lease");
  const retaken = acquireField(recipe.seed);
  assert.notEqual(retaken.texture, backing.texture);
  retaken.release();
  await Promise.resolve();
});

test("soft patina coverage thresholds use the seeded field distribution", () => {
  const seed = 1003;
  const field = acquireField(seed, true);
  const values = generateField(seed);
  const threshold = field.patinaThreshold(0.05);
  let covered = 0;
  for (let i = 0; i < values.length; i += 4) if (values[i + 1] / 255 >= threshold) covered += 1;
  const actualCoverage = covered / (values.length / 4);
  assert.ok(Math.abs(actualCoverage - 0.05) < 0.02, `5% age should select roughly 5% of the seeded field; got ${actualCoverage}`);
  assert.ok(field.patinaThreshold(0.05) > field.patinaThreshold(0.6), "higher age should select a larger upper-tail area");
  assert.equal(field.patinaThreshold(0), 1);
  for (const detail of [0.25, 0.5, 0.75, 1]) {
    const detailThreshold = field.patinaThreshold(0.35, detail, 0, "organic");
    let detailCovered = 0;
    for (let i = 0; i < values.length; i += 4) {
      const broad = values[i + 2] / 255;
      const organic = values[i + 3] / 255;
      if (broad + (organic - broad) * detail >= detailThreshold) detailCovered += 1;
    }
    const detailCoverage = detailCovered / (values.length / 4);
    assert.ok(Math.abs(detailCoverage - 0.35) <= 0.02, `detail ${detail} should retain 35% coverage; got ${detailCoverage}`);
  }
  for (const [detail, morphology] of [[0, 0.25], [0.25, 0.5], [0.5, 0.75], [1, 1]]) {
    const mixedThreshold = field.patinaThreshold(0.35, detail, morphology, "organic");
    let mixedCovered = 0;
    for (let i = 0; i < values.length; i += 4) {
      const broad = values[i + 2];
      const organic = values[i + 3];
      const smooth = broad + (organic - broad) * detail;
      const morphologyField = broad;
      const mixed = (smooth + (morphologyField - smooth) * morphology) / 255;
      if (mixed >= mixedThreshold) mixedCovered += 1;
    }
    const mixedCoverage = mixedCovered / (values.length / 4);
    assert.ok(Math.abs(mixedCoverage - 0.35) <= 0.02, `detail ${detail} morphology ${morphology} should retain requested coverage; got ${mixedCoverage}`);
  }
  const islandThreshold = field.patinaThreshold(0.35, 0, 0, "islands");
  let islandCoverage = 0;
  for (const value of generatePatinaIslandField(seed)) if (value / 255 >= islandThreshold) islandCoverage += 1;
  assert.ok(Math.abs(islandCoverage / (128 * 128) - 0.35) <= 0.03, `island field should retain requested coverage; got ${islandCoverage / (128 * 128)}`);
  assert.throws(() => field.patinaThreshold(0.5, 0, 0, "unsupported"), /model must be legacy, organic, islands, or connected/i);
  assert.throws(() => field.patinaThreshold(0.5, 1.1), /detail must be between 0 and 1/i);
  assert.throws(() => field.patinaThreshold(0.5, 0.5, 1.1), /morphology must be between 0 and 1/i);
  assert.throws(() => field.patinaThreshold(0.5, 0, 0, "organic", 8.1), /scale must be between 0.25 and 8/i);
  assert.throws(() => field.patinaThreshold(1.1), /coverage must be between 0 and 1/i);
  field.release();
});

test("morphology thresholds preserve channel correlation and match shader sampling", () => {
  const seed = 20261212;
  const field = acquireField(seed, true);
  const packed = generateField(seed);
  const islands = generatePatinaIslandField(seed);
  const sample = (data, stride, channel, x, y) => {
    const size = 128;
    const px = ((x % size) + size) % size, py = ((y % size) + size) % size;
    const x0 = Math.floor(px), y0 = Math.floor(py), fx = px - Math.floor(px), fy = py - Math.floor(py);
    const at = (sx, sy) => data[(sy * size + sx) * stride + channel] / 255;
    const top = at(x0, y0) * (1 - fx) + at((x0 + 1) % size, y0) * fx;
    const bottom = at(x0, (y0 + 1) % size) * (1 - fx) + at((x0 + 1) % size, (y0 + 1) % size) * fx;
    return top * (1 - fy) + bottom * fy;
  };
  const assertCoverage = (model, detail, morphology, scale, boundaryRoughness = 0) => {
    const threshold = field.patinaThreshold(0.35, detail, morphology, model, scale, boundaryRoughness);
    const baseFields = [];
    for (let y = 0; y < 128; y += 1) for (let x = 0; x < 128; x += 1) {
      let base, oxide;
      if (model === "organic") {
        const broad = sample(packed, 4, 2, x, y);
        const fine = sample(packed, 4, 3, x, y);
        base = broad + (fine - broad) * detail;
        oxide = Math.abs(scale - 1) < 0.0001 ? broad : sample(packed, 4, 3, x * scale, y * scale);
      } else {
        base = sample(islands, 1, 0, x * scale, y * scale);
        oxide = Math.abs(scale - 1) < 0.0001 ? sample(packed, 4, 2, x, y) : sample(packed, 4, 3, x * scale, y * scale);
      }
      baseFields.push(Math.max(0, Math.min(1, base + (oxide - base) * morphology)));
    }
    const initialThreshold = [...baseFields].sort((a, b) => a - b)[Math.floor((1 - 0.35) * baseFields.length)];
    let covered = 0;
    for (let index = 0; index < baseFields.length; index += 1) {
      const x = index % 128, y = Math.floor(index / 128);
      let combined = baseFields[index];
      if (model === "organic" && boundaryRoughness > 0) {
        const distance = Math.abs(combined - initialThreshold);
        const t = Math.max(0, Math.min(1, (distance - 0.06) / 0.18));
        const boundaryBand = 1 - t * t * (3 - 2 * t);
        combined = Math.max(0, Math.min(1, combined + (sample(packed, 4, 3, x, y) - 0.5) * 0.18 * boundaryRoughness * boundaryBand));
      }
      if (combined >= threshold) covered += 1;
    }
    const actual = covered / (128 * 128);
    assert.ok(Math.abs(actual - 0.35) <= 0.03, `${model} detail ${detail} morphology ${morphology} scale ${scale} should retain requested coverage; got ${actual}`);
  };
  assertCoverage("organic", 0.25, 0.5, 1);
  assertCoverage("organic", 0.25, 0.5, 0.375);
  assertCoverage("organic", 0, 0, 1, 0.25);
  assertCoverage("organic", 0.25, 0.5, 1, 0.75);
  assertCoverage("organic", 0.25, 0.5, 0.375, 1);
  assertCoverage("islands", 0, 0, 0.75);
  assertCoverage("islands", 0, 0.18, 0.75);
  assert.equal(field.patinaThreshold(0.35, 0, 0, "organic", 1, 0), field.patinaThreshold(0.35, 0, 0, "organic", 1), "zero breakup preserves the prior organic threshold exactly");
  assert.ok(Math.abs(field.patinaThreshold(0.35, 0, 0, "organic", 1, 0.75) - field.patinaThreshold(0.35, 0, 0, "organic", 1)) < 0.03, "edge breakup recalculates its threshold while limiting perturbation to the edge band");
  field.release();
});

 test("G1 conductor F0 is independent of neutral tint", () => {
  const surface = { halfSizeMm: new Vector2(15, 9), centreMm: new Vector2() };
  const f0 = [0.955, 0.638, 0.538];
  const material = compileMaterial({ ...recipe, conductorF0: f0, baseColour: "#FFFFFF", tone: 0 }, surface);
  assert.deepEqual(material.color.toArray(), f0);
  material.dispose();
});

test("G1-R4B validates dielectric IOR and native thin-film parameters on dielectric and pearl conductor", () => {
  const surface = { halfSizeMm: new Vector2(15, 9), centreMm: new Vector2() };
  const dielectric = { ...recipe, metalness: 0, ior: 1.46, pearlAmount: 0.15, pearlIor: 1.3, pearlThickness: 250 };
  const material = compileMaterial(dielectric, surface);
  assert.equal(material.ior, 1.46);
  assert.equal(material.iridescence, 0.15);
  assert.equal(material.iridescenceIOR, 1.3);
  assert.deepEqual(material.iridescenceThicknessRange, [250, 250]);
  material.dispose();

  const conductor = compileMaterial({ ...dielectric, metalness: 1 }, surface);
  assert.equal(conductor.iridescence, 0.15);
  conductor.dispose();
  const nonPearlConductor = compileMaterial({ ...dielectric, metalness: 1, pearlAmount: 0 }, surface);
  assert.equal(nonPearlConductor.iridescence, 0);
  nonPearlConductor.dispose();
  assert.equal(isParameterActive("ior", recipe), false);
  assert.equal(isParameterActive("ior", dielectric), true);
  assert.equal(isParameterActive("pearlThickness", { ...dielectric, pearlAmount: 0 }), false, "inactive film thickness stays hidden when pearl response is zero");
  assert.equal(isParameterActive("pearlThickness", dielectric), true);
  for (const invalid of [{ ior: 0.99 }, { ior: Infinity }, { pearlIor: 2.5 }, { pearlThickness: 99 }, { pearlAmount: 1.1 }]) {
    assert.equal(materialRecipeSchema.safeParse({ ...dielectric, ...invalid }).success, false);
  }
});

test("G1-R4B conductor F0 has exactly three bounded linear channels and remains optional", () => {
  const copper = materialRecipeSchema.parse({ ...recipe, conductorF0: [0.955, 0.638, 0.538] });
  assert.deepEqual(copper.conductorF0, [0.955, 0.638, 0.538]);
  assert.equal(linearToHex(copper.conductorF0), "#fad1c2");
  assert.deepEqual(JSON.parse(JSON.stringify(copper)).conductorF0, copper.conductorF0);
  assert.equal(Object.hasOwn(materialRecipeSchema.parse(recipe), "conductorF0"), false);
  assert.equal(Object.hasOwn(JSON.parse(JSON.stringify(materialRecipeSchema.parse({ ...recipe, conductorF0: undefined }))), "conductorF0"), false);

  for (const conductorF0 of [[], [0, 1], [0, 1, .5, .5], [0, 1, "0.5"], [0, 1, Infinity], [0, 1, -0.01], [0, 1, 1.01], null]) {
    assert.equal(materialRecipeSchema.safeParse({ ...recipe, conductorF0 }).success, false);
  }
  assert.deepEqual(materialRecipeSchema.parse({ ...recipe, conductorF0: [0, .5, 1] }).conductorF0, [0, .5, 1]);
});

test("G1-R4B custom transitions retain source identity and optics without the official CYC code", () => {
  const pearl = materialAssignmentSchema.parse({
    kind: "standard",
    finishId: "pearl-fixture",
    cycCode: "CYC-0109",
    recipe: { ...recipe, metalness: 0, ior: 1.5, pearlAmount: 0.15, pearlIor: 1.3, pearlThickness: 250 },
  });
  const custom = applyCustom(pearl, { ...pearl.recipe, pearlThickness: 450 });
  assert.equal(custom.kind, "custom");
  assert.equal(custom.sourcePresetId, "pearl-fixture");
  assert.equal(Object.hasOwn(custom, "cycCode"), false);
  assert.equal(custom.recipe.pearlThickness, 450);
  assert.equal(pearl.recipe.pearlThickness, 250);
  assert.equal(pearl.cycCode, "CYC-0109");
  const updated = applyCustom(custom, { ...custom.recipe, ior: 1.7 });
  assert.equal(updated.sourcePresetId, "pearl-fixture");
  assert.equal(updated.recipe.pearlThickness, 450);
});
