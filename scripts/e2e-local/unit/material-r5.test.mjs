import { test } from "node:test";
import assert from "node:assert/strict";
import { cylinderFixture, periodicPitch, prepareVolumeFixture } from "../../../src/features/editor/lib/materials/curvedFixture.ts";
import { MATERIAL_PARAMETERS, isParameterActive, materialRecipeSchema } from "../../../src/features/editor/lib/materials/recipe.ts";
import { calibrationMappingForGeometry, resolveCalibrationRecipe, supportsCalibrationParameter } from "../../../src/features/editor/pages/calibrationMapping.ts";
import { ShaderLib, SphereGeometry, Vector2 } from "three";
import { compileMaterial } from "../../../src/features/editor/lib/materials/compileMaterial.ts";
import { legacyPatinaEdgeWidthMm, patinaCellSizeGlsl, patinaCellSizeMm, patinaEdgeBandWeight, patinaWavelengthBandsMm } from "../../../src/features/editor/lib/materials/patinaMapping.ts";
const recipe = {
  schemaVersion: 1, baseColour: "#FFFFFF", conductorF0: [0.955, 0.638, 0.538], secondaryColour: "#23130F",
  tone: 0, metalness: 1, roughness: 0.4, anisotropy: 0.75, brushMode: "circular", brushAngle: 0,
  brushOrigin: [0, 0], groovePitch: 0.08, grooveDepth: 0.003, grainSize: 0.12, grainStrength: 0.2,
  oxideCoverage: 0.2, oxideOrigin: [0, 0], patinaSpread: 0.3, patinaMask: "edge", clearcoat: 0,
  coatRoughness: 0.15, seed: 31,
};
test("cylinder arc length and integer period", () => {
 for (const radius of [7.5,15,30]) {
  const s = cylinderFixture(radius,30); const a=s.geometry.getAttribute("g1SurfaceMm");
  s.geometry.computeBoundingBox();
  assert.equal(s.geometry.boundingBox.min.y, -15);
  assert.equal(s.geometry.boundingBox.max.y, 15);
  assert.equal(s.geometry.boundingBox.min.z, -radius);
  assert.equal(s.geometry.boundingBox.max.z, radius);
  assert.ok(Math.abs(a.getX(256)-a.getX(0)-2*Math.PI*radius)<0.0001);
  const pitch=periodicPitch(radius,.08); assert.ok(Math.abs(2*Math.PI*radius/pitch-Math.round(2*Math.PI*radius/pitch))<1e-8);
  s.geometry.dispose();
 }
 assert.throws(()=>periodicPitch(0,.08));
});
test("valid endpoint requests retain a whole number of grooves within the recipe range", () => {
  const { min, max } = MATERIAL_PARAMETERS.groovePitch;
  for (const diameter of [15, 30, 60]) {
    const circumference = Math.PI * diameter;
    for (const requested of [min, min + 0.005, 0.08, max - 0.005, max]) {
      const effective = periodicPitch(diameter / 2, requested);
      assert.equal(materialRecipeSchema.shape.groovePitch.parse(effective), effective);
      const periods = Math.round(circumference / effective);
      assert.ok(Math.abs(effective * periods - circumference) < 1e-12);
      const minPeriods = Math.ceil(circumference / max);
      const maxPeriods = Math.floor(circumference / min);
      assert.ok(periods >= minPeriods && periods <= maxPeriods);
      assert.ok(Math.abs(periods - circumference / requested) < 1);
    }
  }
  assert.throws(() => periodicPitch(15, min / 2));
  assert.throws(() => periodicPitch(0.0001, min));
});
test("volume fixture preserves source positions and supplies a product-local normal frame",()=>{
 const s=new SphereGeometry(15); const g=prepareVolumeFixture(s);
 assert.equal(s.hasAttribute("g1ProductMm"),false);
 assert.deepEqual(g.getAttribute("g1ProductMm").array,s.getAttribute("position").array);
 assert.equal(s.hasAttribute("g1ProductNormal"),false);
 assert.deepEqual(g.getAttribute("g1ProductNormal").array,s.getAttribute("normal").array);
 g.dispose(); s.dispose();
});
test("patina spread resolves to the shader's physical millimetre cell scale", () => {
  assert.equal(patinaCellSizeMm(0), 0.08);
  assert.equal(patinaCellSizeMm(0.3), 0.32);
  assert.equal(patinaCellSizeMm(1), 0.88);
  assert.equal(patinaCellSizeGlsl("r5Spread"), "(0.08 + 0.8 * r5Spread)");
  assert.throws(() => patinaCellSizeMm(1.01), /between 0 and 1/);
});
test("patina Lab wavelength readout reflects the packed shader frequency bands", () => {
  assert.deepEqual(patinaWavelengthBandsMm(0), { broad: [0.32, 2.56], fine: [0.16, 1.28], morphology: [(128 / 96) * 0.08, 4 * 0.08], organicWarp: [(128 / 5) * 0.08, (128 / 3) * 0.08] });
  assert.deepEqual(patinaWavelengthBandsMm(0.3), { broad: [1.28, 10.24], fine: [0.64, 5.12], morphology: [(128 / 96) * 0.32, 4 * 0.32], organicWarp: [(128 / 5) * 0.32, (128 / 3) * 0.32] });
  assert.throws(() => patinaWavelengthBandsMm(-0.1), /between 0 and 1/);
});
test("optional edge controls validate, preserve old recipes, and use millimetres", () => {
  const legacy = materialRecipeSchema.parse({ ...recipe, patinaMask: "uniform" });
  assert.equal(legacy.patinaEdgeWidthMm, undefined);
  assert.equal(legacy.patinaPatchContribution, undefined);
  const edited = materialRecipeSchema.parse({ ...recipe, patinaEdgeWidthMm: 0.75, patinaPatchContribution: 0.1 });
  assert.equal(edited.patinaEdgeWidthMm, 0.75);
  assert.equal(edited.patinaPatchContribution, 0.1);
  assert.throws(() => materialRecipeSchema.parse({ ...recipe, patinaEdgeWidthMm: 0 }));
  assert.throws(() => materialRecipeSchema.parse({ ...recipe, patinaPatchContribution: 1.01 }));
  assert.equal(isParameterActive("patinaEdgeWidthMm", legacy), false);
  assert.equal(isParameterActive("patinaPatchContribution", legacy), false);
  const edge = materialRecipeSchema.parse({ ...recipe, patinaMask: "edge" });
  assert.equal(isParameterActive("patinaEdgeWidthMm", edge), true);
  assert.equal(isParameterActive("patinaPatchContribution", edge), true);
  assert.equal(legacyPatinaEdgeWidthMm(7.5), 2.625);
  assert.equal(legacyPatinaEdgeWidthMm(15), 5.25);
  assert.equal(legacyPatinaEdgeWidthMm(30), 10.5);
  assert.equal(patinaEdgeBandWeight(0, 0.75), 1);
  assert.equal(patinaEdgeBandWeight(0.375, 0.75), 0.5);
  assert.equal(patinaEdgeBandWeight(0.75, 0.75), 0);
  assert.throws(() => patinaEdgeBandWeight(-0.1, 0.75));
});
test("organic patina frequency is an additive, validated Lab control", () => {
  const legacy = materialRecipeSchema.parse(recipe);
  assert.equal(legacy.patinaMorphologyScale, 1, "older saved recipes keep the prior morphology frequency");
  assert.equal(isParameterActive("patinaMorphologyScale", legacy), false);
  const tuned = materialRecipeSchema.parse({ ...legacy, patinaMorphology: 0.5, patinaMorphologyScale: 2.25 });
  assert.equal(tuned.patinaMorphologyScale, 2.25);
  assert.equal(isParameterActive("patinaMorphologyScale", tuned), true);
  assert.throws(() => materialRecipeSchema.parse({ ...legacy, patinaMorphologyScale: 0.2 }));
  assert.throws(() => materialRecipeSchema.parse({ ...legacy, patinaMorphologyScale: 8.1 }));
  assert.equal(materialRecipeSchema.parse({ ...legacy, patinaMorphologyScale: 8 }).patinaMorphologyScale, 8);
  for (const mapping of ["planar", "radial", "cylinder", "volume"]) {
    assert.equal(supportsCalibrationParameter("patinaMorphologyScale", mapping), true);
  }
  assert.equal(supportsCalibrationParameter("patinaMorphologyScale", "fallback"), false);
});
test("soft-coverage oxide boundary softness is an additive, filtered Lab control", () => {
  const legacy = materialRecipeSchema.parse(recipe);
  assert.equal(legacy.patinaBoundarySoftness, 0.1, "older recipes retain the previous 0.1 shader filter");
  assert.equal(isParameterActive("patinaBoundarySoftness", legacy), false);
  const enabled = materialRecipeSchema.parse({ ...legacy, oxideCoverage: 0.5, patinaMode: "softCoverage", patinaBoundarySoftness: 0.04 });
  assert.equal(isParameterActive("patinaBoundarySoftness", enabled), true);
  assert.throws(() => materialRecipeSchema.parse({ ...enabled, patinaBoundarySoftness: 0.005 }));
  assert.throws(() => materialRecipeSchema.parse({ ...enabled, patinaBoundarySoftness: 0.51 }));
  for (const mapping of ["planar", "radial", "cylinder", "volume"]) {
    assert.equal(supportsCalibrationParameter("patinaBoundarySoftness", mapping), true);
  }
  assert.equal(supportsCalibrationParameter("patinaBoundarySoftness", "fallback"), false);
  assert.equal(isParameterActive("patinaBoundarySoftness", { ...enabled, patinaMode: "linearBlend" }), false);
});
test("soft-coverage material blend strength is separate from fractional oxide coverage", () => {
  const legacy = materialRecipeSchema.parse(recipe);
  assert.equal(legacy.patinaMaterialBlend, 0.5, "older recipes preserve the previous half-strength oxide contribution");
  assert.equal(isParameterActive("patinaMaterialBlend", legacy), false);
  const enabled = materialRecipeSchema.parse({ ...legacy, oxideCoverage: 0.42, patinaMode: "softCoverage", patinaMaterialBlend: 0.85 });
  assert.equal(isParameterActive("patinaMaterialBlend", enabled), true);
  assert.throws(() => materialRecipeSchema.parse({ ...enabled, patinaMaterialBlend: -0.01 }));
  assert.throws(() => materialRecipeSchema.parse({ ...enabled, patinaMaterialBlend: 1.01 }));
  assert.equal(isParameterActive("patinaMaterialBlend", { ...enabled, patinaMode: "linearBlend" }), false);
  for (const mapping of ["planar", "radial", "cylinder", "volume"]) assert.equal(supportsCalibrationParameter("patinaMaterialBlend", mapping), true);
  assert.equal(supportsCalibrationParameter("patinaMaterialBlend", "fallback"), false);
});
test("conductor reflectance retention is a bounded, renderer-bound soft-oxide control", () => {
  const legacy = materialRecipeSchema.parse(recipe);
  assert.equal(legacy.patinaReflectanceRetention, 0);
  assert.equal(isParameterActive("patinaReflectanceRetention", legacy), false);
  const enabled = materialRecipeSchema.parse({ ...legacy, oxideCoverage: 0.4, patinaMode: "softCoverage" });
  assert.equal(isParameterActive("patinaReflectanceRetention", enabled), true);
  assert.equal(isParameterActive("patinaReflectanceRetention", { ...enabled, metalness: 0.9 }), false);
  assert.equal(isParameterActive("patinaReflectanceRetention", { ...enabled, conductorF0: undefined }), false);
  assert.equal(isParameterActive("patinaReflectanceRetention", { ...enabled, patinaMode: "linearBlend" }), false);
  assert.throws(() => materialRecipeSchema.parse({ ...enabled, patinaReflectanceRetention: -0.01 }));
  assert.throws(() => materialRecipeSchema.parse({ ...enabled, patinaReflectanceRetention: 1.01 }));
  for (const mapping of ["planar", "radial", "cylinder", "volume"]) {
    assert.equal(supportsCalibrationParameter("patinaReflectanceRetention", mapping), true);
  }
  assert.equal(supportsCalibrationParameter("patinaReflectanceRetention", "fallback"), false);
  const surface = { halfSizeMm: new Vector2(15, 15), centreMm: new Vector2() };
  for (const mapping of ["planar", "radial", "cylinder", "volume"]) {
    const material = compileMaterial(materialRecipeSchema.parse({ ...enabled, patinaReflectanceRetention: 0.75 }), surface, mapping);
    const shader = structuredClone(ShaderLib.physical);
    material.onBeforeCompile(shader, null);
    const volumePath = mapping === "cylinder" || mapping === "volume";
    const uniformName = volumePath ? "r5ReflectanceRetention" : "g1ReflectanceRetention";
    assert.equal(shader.uniforms[uniformName].value, 0.75, `${mapping} binds conductor retention`);
    assert.match(shader.fragmentShader, volumePath
      ? /mix\(vec3\(0\.04\), material\.specularColor, r5ReflectanceRetention\)/
      : /mix\(vec3\(0\.04\), material\.specularColor, g1ReflectanceRetention\)/);
    material.dispose();
  }
});
test("separate oxide roughness is optional for compatibility and reaches every supported compiler path", () => {
  const legacy = materialRecipeSchema.parse(recipe);
  assert.equal(legacy.patinaRoughness, undefined, "old version-1 recipes retain their prior roughness path");
  const enabled = materialRecipeSchema.parse({ ...legacy, oxideCoverage: 0.4, patinaMode: "softCoverage" });
  assert.equal(isParameterActive("patinaRoughness", enabled), true);
  assert.equal(isParameterActive("patinaRoughness", { ...enabled, patinaMode: "linearBlend" }), false);
  assert.throws(() => materialRecipeSchema.parse({ ...enabled, patinaRoughness: 0.052 }));
  assert.throws(() => materialRecipeSchema.parse({ ...enabled, patinaRoughness: 1.01 }));
  for (const mapping of ["planar", "radial", "cylinder", "volume"]) {
    assert.equal(supportsCalibrationParameter("patinaRoughness", mapping), true);
    const material = compileMaterial(enabled, { halfSizeMm: new Vector2(15, 15), centreMm: new Vector2() }, mapping);
    const shader = structuredClone(ShaderLib.physical);
    material.onBeforeCompile(shader, null);
    assert.equal(shader.uniforms.g1OxideRoughness, undefined, `${mapping} leaves old recipes opt-in`);
    assert.doesNotMatch(shader.fragmentShader, /material\.roughness = mix\(material\.roughness, (?:g1|r5)OxideRoughness/);
    material.dispose();

    const tuned = compileMaterial(materialRecipeSchema.parse({ ...enabled, patinaRoughness: 0.78 }), { halfSizeMm: new Vector2(15, 15), centreMm: new Vector2() }, mapping);
    const tunedShader = structuredClone(ShaderLib.physical);
    tuned.onBeforeCompile(tunedShader, null);
    const curved = mapping === "cylinder" || mapping === "volume";
    const uniformName = curved ? "r5OxideRoughness" : "g1OxideRoughness";
    assert.equal(tunedShader.uniforms[uniformName].value, 0.78, `${mapping} binds the oxide target`);
    assert.match(tunedShader.fragmentShader, curved
      ? /material\.roughness = mix\(material\.roughness, r5OxideRoughness, r5Mix\)/
      : /material\.roughness = mix\(material\.roughness, g1OxideRoughness, g1Mix\)/);
    tuned.dispose();
  }
  assert.equal(supportsCalibrationParameter("patinaRoughness", "fallback"), false);
});

test("Pearl Nickel film controls stay hidden until pearl response is active", () => {
  const pearlNickel = materialRecipeSchema.parse({
    ...recipe,
    metalness: 1,
    pearlAmount: 0,
    pearlIor: 1.3,
    pearlThickness: 500,
  });
  assert.equal(isParameterActive("pearlAmount", pearlNickel), true, "response control remains available for an explicit Lab experiment");
  assert.equal(isParameterActive("pearlIor", pearlNickel), false, "film IOR has no renderer effect at zero response");
  assert.equal(isParameterActive("pearlThickness", pearlNickel), false, "film thickness has no renderer effect at zero response");
  const activePearl = materialRecipeSchema.parse({ ...pearlNickel, pearlAmount: 0.2 });
  assert.equal(isParameterActive("pearlIor", activePearl), true);
  assert.equal(isParameterActive("pearlThickness", activePearl), true);
  const dielectric = materialRecipeSchema.parse({ ...recipe, metalness: 0.2, pearlAmount: 0, pearlIor: undefined, pearlThickness: undefined });
  assert.equal(isParameterActive("pearlAmount", dielectric), true, "dielectric recipes can enable pearl response");
  assert.equal(isParameterActive("pearlIor", dielectric), false);
  const activeDielectricPearl = materialRecipeSchema.parse({ ...dielectric, pearlAmount: 0.2, pearlIor: 1.3, pearlThickness: 500 });
  assert.equal(isParameterActive("pearlIor", activeDielectricPearl), true);
  assert.equal(isParameterActive("pearlThickness", activeDielectricPearl), true);
});
test("calibration controls expose only parameters bound to each surface mapping", () => {
  assert.equal(calibrationMappingForGeometry("cylinder"), "cylinder");
  assert.equal(calibrationMappingForGeometry("disc"), "radial");
  assert.equal(calibrationMappingForGeometry("plate"), "planar");
  assert.equal(calibrationMappingForGeometry("sphere"), "volume");
  assert.equal(calibrationMappingForGeometry("product"), "volume");
  assert.equal(supportsCalibrationParameter("brushAngle", "cylinder"), false);
  assert.equal(supportsCalibrationParameter("grainStrength", "cylinder"), true);
  assert.equal(supportsCalibrationParameter("microRoughness", "cylinder"), true);
  assert.equal(supportsCalibrationParameter("patinaPatchContribution", "planar"), true);
  assert.equal(supportsCalibrationParameter("patinaPatchContribution", "radial"), true);
  assert.equal(supportsCalibrationParameter("patinaEdgeWidthMm", "radial"), true);
  assert.equal(supportsCalibrationParameter("patinaEdgeWidthMm", "cylinder"), true);
  assert.equal(supportsCalibrationParameter("patinaEdgeWidthMm", "planar"), false);
  assert.equal(supportsCalibrationParameter("patinaEdgeWidthMm", "volume"), false);
  assert.equal(supportsCalibrationParameter("oxideCoverage", "cylinder"), true);
  assert.equal(supportsCalibrationParameter("patinaSpread", "cylinder"), true);
  assert.equal(supportsCalibrationParameter("patinaDetail", "planar"), true);
  assert.equal(supportsCalibrationParameter("patinaDetail", "radial"), true);
  assert.equal(supportsCalibrationParameter("patinaDetail", "cylinder"), true);
  assert.equal(supportsCalibrationParameter("patinaDetail", "volume"), true);
  assert.equal(supportsCalibrationParameter("patinaMorphology", "planar"), true);
  assert.equal(supportsCalibrationParameter("patinaMorphology", "radial"), true);
  assert.equal(supportsCalibrationParameter("patinaMorphology", "cylinder"), true);
  assert.equal(supportsCalibrationParameter("patinaMorphology", "volume"), true);
  assert.equal(supportsCalibrationParameter("patinaMorphologyScale", "volume"), true);
  assert.equal(supportsCalibrationParameter("patinaBoundarySoftness", "volume"), true);
  assert.equal(supportsCalibrationParameter("patinaMaterialBlend", "volume"), true);
  assert.equal(supportsCalibrationParameter("patinaReflectanceRetention", "volume"), true);
  assert.equal(supportsCalibrationParameter("patinaRoughness", "volume"), true);
  assert.equal(supportsCalibrationParameter("patinaMorphology", "fallback"), false);
  assert.equal(supportsCalibrationParameter("patinaDetail", "fallback"), false);
  assert.equal(supportsCalibrationParameter("grainStrength", "volume"), true);
  assert.equal(supportsCalibrationParameter("microRoughness", "volume"), true);
  assert.equal(supportsCalibrationParameter("oxideCoverage", "volume"), true);
  assert.equal(supportsCalibrationParameter("brushAngle", "volume"), true);
  assert.equal(supportsCalibrationParameter("anisotropy", "volume"), true);
  assert.equal(supportsCalibrationParameter("groovePitch", "volume"), true);
  assert.equal(supportsCalibrationParameter("grooveDepth", "volume"), true);
  assert.equal(supportsCalibrationParameter("oxideCoverage", "fallback"), false);
  assert.equal(supportsCalibrationParameter("grooveDepth", "fallback"), false);
  assert.equal(supportsCalibrationParameter("microRoughness", "fallback"), false);
});
test("soft-coverage boundary control reaches each shared material compiler path", () => {
  const surface = { halfSizeMm: new Vector2(15, 15), centreMm: new Vector2() };
  for (const mapping of ["planar", "radial", "cylinder", "volume"]) {
    const material = compileMaterial(materialRecipeSchema.parse({
      ...recipe, oxideCoverage: 0.55, patinaMode: "softCoverage", patinaBoundarySoftness: 0.035,
    }), surface, mapping);
    const shader = structuredClone(ShaderLib.physical);
    material.onBeforeCompile(shader, null);
    const volumePath = mapping === "cylinder" || mapping === "volume";
    const uniformName = volumePath ? "r5BoundarySoftness" : "g1BoundarySoftness";
    assert.equal(shader.uniforms[uniformName].value, 0.035, `${mapping} binds the editable softness`);
    assert.match(shader.fragmentShader, volumePath
      ? /r5PatinaFilter = max\(r5BoundarySoftness, fwidth\(r5CoverageMask\)\)/
      : /g1PatinaFilter = max\(g1BoundarySoftness, fwidth\(g1PatinaField\)\)/);
    material.dispose();
  }
});
test("organic oxidation edge breakup is renderer-bound and only active for its supported recipe path", () => {
  const surface = { halfSizeMm: new Vector2(15, 15), centreMm: new Vector2() };
  const organic = { ...recipe, patinaMode: "softCoverage", patinaFieldModel: "organic", patinaBoundaryRoughness: 0.65 };
  assert.equal(isParameterActive("patinaBoundaryRoughness", materialRecipeSchema.parse(organic)), true);
  assert.equal(isParameterActive("patinaBoundaryRoughness", materialRecipeSchema.parse({ ...organic, patinaMode: "linearBlend" })), false);
  assert.equal(isParameterActive("patinaBoundaryRoughness", materialRecipeSchema.parse({ ...organic, patinaFieldModel: "legacy" })), false);
  assert.equal(MATERIAL_PARAMETERS.patinaBoundaryRoughness.min, 0);
  assert.equal(MATERIAL_PARAMETERS.patinaBoundaryRoughness.max, 1);
  for (const mapping of ["planar", "radial", "cylinder", "volume"]) {
    assert.equal(supportsCalibrationParameter("patinaBoundaryRoughness", mapping), true);
    const material = compileMaterial(materialRecipeSchema.parse(organic), surface, mapping);
    const shader = structuredClone(ShaderLib.physical);
    material.onBeforeCompile(shader, null);
    const volumePath = mapping === "cylinder" || mapping === "volume";
    const uniformName = volumePath ? "r5BoundaryRoughness" : "g1BoundaryRoughness";
    assert.equal(shader.uniforms[uniformName].value, 0.65, `${mapping} binds the Lab control`);
    assert.match(shader.fragmentShader, volumePath
      ? /r5BoundaryBand = 1\.0 - smoothstep\(0\.06, 0\.24, abs\(r5Patch - r5Threshold\)\);[\s\S]*r5Patch = clamp\(r5Patch \+ \(r5EdgeNoise - 0\.5\) \* 0\.18 \* r5BoundaryRoughness \* r5BoundaryBand/
      : /g1BoundaryBand = 1\.0 - smoothstep\(0\.06, 0\.24, abs\(g1Patch - g1Threshold\)\);[\s\S]*g1Patch = clamp\(g1Patch \+ \(g1EdgeNoise - 0\.5\) \* 0\.18 \* g1BoundaryRoughness \* g1BoundaryBand/);
    material.dispose();
  }
  assert.equal(supportsCalibrationParameter("patinaBoundaryRoughness", "fallback"), false);
});
test("soft-coverage material blend is bound by each shared compiler path", () => {
  const surface = { halfSizeMm: new Vector2(15, 15), centreMm: new Vector2() };
  for (const mapping of ["planar", "radial", "cylinder", "volume"]) {
    const material = compileMaterial(materialRecipeSchema.parse({ ...recipe, oxideCoverage: 0.4, patinaMode: "softCoverage", patinaMaterialBlend: 0.8 }), surface, mapping);
    const shader = structuredClone(ShaderLib.physical);
    material.onBeforeCompile(shader, null);
    const volumePath = mapping === "cylinder" || mapping === "volume";
    const uniformName = volumePath ? "r5MaterialBlend" : "g1MaterialBlend";
    assert.equal(shader.uniforms[uniformName].value, 0.8, `${mapping} binds the blend strength`);
    assert.match(shader.fragmentShader, volumePath
      ? /r5Mix = r5Coverage > 0\.0 \? r5MaterialBlend \* smoothstep\(/
      : /g1Mix = g1Coverage > 0\.0 \? g1MaterialBlend \* smoothstep\(/);
    material.dispose();
  }
});
test("surface mappings preserve product-local linear brushing while retaining explicit cylinder/circle limitations", () => {
  const circle = { ...recipe, brushMode: "circular" };
  const cylinder = resolveCalibrationRecipe(circle, "cylinder", 0.081);
  assert.equal(circle.brushMode, "circular");
  assert.equal(cylinder.brushMode, "off");
  assert.equal(cylinder.brushAngle, 90);
  assert.equal(cylinder.groovePitch, 0.081);
  assert.equal(cylinder.grainStrength, recipe.grainStrength);
  assert.equal(cylinder.oxideCoverage, recipe.oxideCoverage);
  assert.equal(cylinder.patinaMask, "edge");

  const sphereInput = { ...recipe, brushMode: "linear", anisotropy: 0.6, grainStrength: 0.25, oxideCoverage: 0.55, patinaMask: "edge" };
  const sphere = resolveCalibrationRecipe(sphereInput, "volume");
  assert.equal(sphereInput.brushMode, "linear", "the authored recipe must remain unchanged");
  assert.equal(sphere.brushMode, "linear");
  assert.equal(sphere.anisotropy, 0.6);
  assert.equal(sphere.grainStrength, 0.25);
  assert.equal(sphere.oxideCoverage, 0.55);
  assert.equal(sphere.patinaMask, "uniform", "edge mask is not meaningful on a closed spherical volume");
  const circularVolume = resolveCalibrationRecipe({ ...recipe, brushMode: "circular" }, "volume");
  assert.equal(circularVolume.brushMode, "off", "circular brushing remains unsupported on volume surfaces");
  const radialAuthored = { ...recipe, brushMode: "radial" };
  const radialVolume = resolveCalibrationRecipe(radialAuthored, "volume");
  assert.equal(radialVolume.brushMode, "radial");
  assert.equal(radialVolume.anisotropy, radialAuthored.anisotropy);
  const radialCylinder = resolveCalibrationRecipe(radialAuthored, "cylinder");
  assert.equal(radialCylinder.brushMode, "off", "radial-line brushing remains unsupported on cylindrical fixtures");
  assert.equal(radialAuthored.brushMode, "radial", "geometry fallback does not rewrite the saved recipe");
  const radial = resolveCalibrationRecipe({ ...recipe, patinaMask: "edge" }, "radial");
  assert.equal(radial.patinaMask, "edge", "radial disc mapping retains its ring patina assignment");
  const fallback = resolveCalibrationRecipe(recipe, "fallback");
  assert.equal(fallback.oxideCoverage, 0, "unknown surfaces still fail closed");
  assert.equal(fallback.microRoughness, 0);
});
test("shared compilers bind editable organic oxide frequency across surface mappings", () => {
  const surface = { halfSizeMm: new Vector2(15, 15), centreMm: new Vector2() };
  const planar = compileMaterial(materialRecipeSchema.parse({ ...recipe, patinaMorphology: 0.6, patinaMorphologyScale: 2 }), surface, "planar");
  const planarShader = structuredClone(ShaderLib.physical);
  planar.onBeforeCompile(planarShader, null);
  assert.equal(planarShader.uniforms.g1MorphologyScale.value, 2);
  assert.match(planarShader.fragmentShader, /g1Lattice\(\(vG1Mm - g1OxideOrigin\) \* g1MorphologyScale/);
  assert.match(planarShader.fragmentShader, /g1MorphologyField = texture2D\(g1Field, g1MorphologyUv\)\.a/);
  planar.dispose();

  const radial = compileMaterial(materialRecipeSchema.parse({ ...recipe, patinaMorphology: 0.6, patinaMorphologyScale: 0.5 }), surface, "radial");
  const radialShader = structuredClone(ShaderLib.physical);
  radial.onBeforeCompile(radialShader, null);
  assert.equal(radialShader.uniforms.g1MorphologyScale.value, 0.5);
  assert.match(radialShader.fragmentShader, /g1MorphologyUv/);
  radial.dispose();

  const sphere = compileMaterial(materialRecipeSchema.parse({ ...recipe, patinaMorphology: 0.6, patinaMorphologyScale: 2.25 }), surface, "volume");
  const sphereShader = structuredClone(ShaderLib.physical);
  sphere.onBeforeCompile(sphereShader, null);
  assert.equal(sphereShader.uniforms.r5MorphologyScale.value, 2.25);
  assert.match(sphereShader.fragmentShader, /r5FieldMorphology\(r5MorphologyP, vR5Normal\)/);
  assert.match(sphereShader.fragmentShader, /float r5FieldMorphology\(vec3 p, vec3 n\)/);
  sphere.dispose();

  const cylinder = compileMaterial(materialRecipeSchema.parse({ ...recipe, patinaMorphology: 0.4, patinaMorphologyScale: 1.75 }), surface, "cylinder");
  const cylinderShader = structuredClone(ShaderLib.physical);
  cylinder.onBeforeCompile(cylinderShader, null);
  assert.equal(cylinderShader.uniforms.r5MorphologyScale.value, 1.75);
  assert.match(cylinderShader.fragmentShader, /r5FieldMorphology\(r5MorphologyP, vR5Normal\)/);
  cylinder.dispose();
});
test("curved compilers bind product-local oxide detail, grain, and cylinder edge controls", () => {
  const surface = { halfSizeMm: new Vector2(15, 15), centreMm: new Vector2() };
  const sphere = compileMaterial(materialRecipeSchema.parse({ ...recipe, brushMode: "linear", brushAngle: 45, microRoughness: 0.25, patinaDetail: 0.4, patinaMorphology: 0.65, patinaMode: "softCoverage" }), surface, "volume");
  assert.match(sphere.customProgramCacheKey(), /softCoverage/);
  const sphereShader = structuredClone(ShaderLib.physical);
  sphere.onBeforeCompile(sphereShader, null);
  assert.equal(sphereShader.uniforms.r5MicroRoughness.value, 0.25);
  assert.equal(sphereShader.uniforms.r5Detail.value, 0.4);
  assert.equal(sphereShader.uniforms.r5Morphology.value, 0.65);
  assert.ok(sphereShader.uniforms.r5Threshold.value >= 0 && sphereShader.uniforms.r5Threshold.value <= 1);
  assert.match(sphereShader.vertexShader, /g1ProductMm/);
  assert.match(sphereShader.vertexShader, /g1ProductNormal/);
  assert.match(sphereShader.vertexShader, /vR5BrushAcrossView = normalize\(mat3\(modelViewMatrix\) \* r5BrushAcross\)/);
  assert.match(sphereShader.fragmentShader, /r5GrooveHeight = sin\(r5Distance \* r5Frequency\)/);
  assert.match(sphereShader.fragmentShader, /r5AcrossTangent = r5AcrossView - normal \* dot\(normal, r5AcrossView\)/);
  assert.match(sphereShader.fragmentShader, /material\.anisotropyT = normalize/);
  assert.match(sphereShader.fragmentShader, /r5PatinaThreshold = r5Threshold/);
  assert.match(sphereShader.fragmentShader, /r5PatinaFilter = max\(r5BoundarySoftness, fwidth\(r5CoverageMask\)\)/);
  assert.equal(sphereShader.uniforms.r5BoundarySoftness.value, 0.1, "default preserves previous soft-coverage filtering");
  assert.match(sphereShader.fragmentShader, /r5Mix = r5Coverage > 0\.0 \? r5MaterialBlend \* smoothstep\(r5PatinaThreshold - r5PatinaFilter, r5PatinaThreshold \+ r5PatinaFilter, r5CoverageMask\) : 0\.0/);
  assert.equal(sphereShader.uniforms.r5MaterialBlend.value, 0.5, "default preserves prior half-strength blend");
  assert.match(sphereShader.fragmentShader, /r5FieldPatina/);
  assert.match(sphereShader.fragmentShader, /mix\(r5PatinaSamples\.y, r5PatinaSamples\.z, r5Detail\)/);
  assert.match(sphereShader.fragmentShader, /mix\(r5SmoothPatch, r5MorphologyField, r5Morphology\)/);
  assert.match(sphereShader.fragmentShader, /material\.roughness = clamp\(material\.roughness \+ \(g1RoughnessGrain - 0\.5\) \* r5MicroRoughness/);
  assert.match(sphereShader.fragmentShader, /r5OxideCell = \(0\.08 \+ 0\.8 \* r5Spread\)/);
  sphere.dispose();

  const cylinder = compileMaterial(materialRecipeSchema.parse(recipe), surface, "cylinder");
  const cylinderShader = structuredClone(ShaderLib.physical);
  cylinder.onBeforeCompile(cylinderShader, null);
  assert.ok(cylinderShader.uniforms.r5Threshold.value >= 0 && cylinderShader.uniforms.r5Threshold.value <= 1);
  assert.equal(cylinderShader.uniforms.r5EdgeWidthMm.value, -1, "old recipes retain normalized cylinder edge mapping");
  assert.equal(cylinderShader.uniforms.r5PatchContribution.value, -1, "old recipes retain the original 60/40 patch-rim mixture");
  assert.match(cylinderShader.vertexShader, /g1SurfaceMm/);
  assert.match(cylinderShader.fragmentShader, /r5AxialRim/);
  assert.match(cylinderShader.fragmentShader, /if \(r5EdgeWidthMm > 0\.0\)/);
  assert.match(cylinderShader.fragmentShader, /r5OxideCell = \(0\.08 \+ 0\.8 \* r5Spread\)/);
  assert.match(cylinderShader.fragmentShader, /r5Mix = r5Coverage \* r5CoverageMask/);
  assert.match(cylinderShader.fragmentShader, /material\.specularColor = mix\(material\.specularColor, mix\(vec3\(0\.04\), material\.specularColor, r5ReflectanceRetention\), r5Mix\)/);
  assert.match(cylinderShader.fragmentShader, /r5MicroRoughness/);
  assert.match(cylinderShader.fragmentShader, /r5FieldPatina/);
  assert.equal(cylinderShader.uniforms.r5Detail.value, 0);
  cylinder.dispose();

  const physicalEdge = compileMaterial(materialRecipeSchema.parse({ ...recipe, patinaEdgeWidthMm: 0.75, patinaPatchContribution: 0.1 }), surface, "radial");
  const physicalEdgeShader = structuredClone(ShaderLib.physical);
  physicalEdge.onBeforeCompile(physicalEdgeShader, null);
  assert.equal(physicalEdgeShader.uniforms.g1EdgeWidthMm.value, 0.75);
  assert.equal(physicalEdgeShader.uniforms.g1PatchContribution.value, 0.1);
  assert.match(physicalEdgeShader.fragmentShader, /g1SurfaceRadiusMm = min\(g1HalfSize\.x, g1HalfSize\.y\)/);
  assert.match(physicalEdgeShader.fragmentShader, /mix\(g1Rim, g1Patch, g1PatchContribution\)/);
  physicalEdge.dispose();

  const physicalCylinder = compileMaterial(materialRecipeSchema.parse({ ...recipe, patinaEdgeWidthMm: 1.25, patinaPatchContribution: 0.2 }), surface, "cylinder");
  const physicalCylinderShader = structuredClone(ShaderLib.physical);
  physicalCylinder.onBeforeCompile(physicalCylinderShader, null);
  assert.equal(physicalCylinderShader.uniforms.r5EdgeWidthMm.value, 1.25);
  assert.equal(physicalCylinderShader.uniforms.r5PatchContribution.value, 0.2);
  assert.match(physicalCylinderShader.fragmentShader, /r5DistanceToEndMm \/ r5EdgeWidthMm/);
  physicalCylinder.dispose();

  const planar = compileMaterial(materialRecipeSchema.parse(recipe), surface, "planar");
  const planarShader = structuredClone(ShaderLib.physical);
  planar.onBeforeCompile(planarShader, null);
  assert.match(planarShader.fragmentShader, /g1Lattice\(vG1Mm - g1OxideOrigin, \(0\.08 \+ 0\.8 \* g1Spread\)\)/);
  planar.dispose();

  const radial = compileMaterial(materialRecipeSchema.parse(recipe), surface, "radial");
  assert.match(radial.customProgramCacheKey(), /wincyc-g1-radial-r162-v3/);
  const radialShader = structuredClone(ShaderLib.physical);
  radial.onBeforeCompile(radialShader, null);
  assert.match(radialShader.fragmentShader, /length\(g1EdgeXY\) - 0\.65/);
  assert.equal(radialShader.uniforms.g1EdgeWidthMm.value, -1, "old recipes keep normalized radial edge width");
  assert.equal(radialShader.uniforms.g1PatchContribution.value, -1, "old recipes keep the original 60/40 edge blend");
  assert.match(radialShader.fragmentShader, /: 0\.6 \* g1Rim \+ 0\.4 \* g1Patch;/);
  assert.match(radialShader.fragmentShader, /float g1PatinaField = mix\(g1Patch, g1EdgeField, g1Edge\)/);
  assert.equal(radialShader.uniforms.g1Detail.value, 0);
  assert.match(radialShader.fragmentShader, /mix\(g1PatinaSamples\.y, g1PatinaSamples\.z, g1Detail\)/);
  radial.dispose();
});

test("volume radial reflections use a local axis, integer periods and a filtered hub", () => {
  const radial = resolveCalibrationRecipe(materialRecipeSchema.parse({...recipe,brushMode:"radial"}),"volume");
  const mat = compileMaterial(radial,{halfSizeMm:new Vector2(12,12),centreMm:new Vector2()},"volume");
  const shader={uniforms:{},fragmentShader:ShaderLib.physical.fragmentShader, vertexShader:ShaderLib.physical.vertexShader};
  mat.onBeforeCompile(shader);
  assert.equal(shader.uniforms.r5BrushMode.value,2);
  assert.equal(shader.uniforms.g1Anisotropy.value,radial.anisotropy);
  assert.ok(Number.isInteger(shader.uniforms.r5RadialCycles.value));
  assert.match(shader.vertexShader,/vR5Mm.xy - r5BrushOrigin.xy/);
  assert.match(shader.fragmentShader,/radialBrush \? hub/);
  mat.dispose();
});

test("Lab smoothing is bounded and remains optional on existing recipes",()=>{
  assert.equal(materialRecipeSchema.parse(recipe).smoothingAngle,undefined);
  for (const smoothingAngle of [0,25,45]) assert.equal(materialRecipeSchema.parse({...recipe,smoothingAngle}).smoothingAngle,smoothingAngle);
  for (const smoothingAngle of [-1,46,Infinity]) assert.equal(materialRecipeSchema.safeParse({...recipe,smoothingAngle}).success,false);
});
