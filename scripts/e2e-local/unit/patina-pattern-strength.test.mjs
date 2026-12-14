import { test } from "node:test";
import assert from "node:assert/strict";
import { ShaderLib, Vector2 } from "three";
import { compileMaterial } from "../../../src/features/editor/lib/materials/compileMaterial.ts";
import { materialRecipeSchema, isParameterActive } from "../../../src/features/editor/lib/materials/recipe.ts";
import { supportsCalibrationParameter } from "../../../src/features/editor/pages/calibrationMapping.ts";
import { parseWincCalibrationProfiles } from "../../../src/features/editor/pages/calibrationRecipeProfiles.ts";
import { WINC_FINISHES, wincFinishAssignment } from "../../../src/features/editor/pages/wincRecipes.ts";

const base = {
  schemaVersion: 1, baseColour: "#805039", conductorF0: [0.955, 0.638, 0.538], secondaryColour: "#23130F",
  tone: 0, metalness: 1, roughness: 0.4, anisotropy: 0.2, brushMode: "linear", brushAngle: 0,
  brushOrigin: [0, 0], groovePitch: 0.08, grooveDepth: 0.003, grainSize: 0.12, grainStrength: 0.2,
  oxideCoverage: 0.42, oxideOrigin: [0, 0], patinaSpread: 0.3, patinaMask: "edge", clearcoat: 0,
  coatRoughness: 0.15, seed: 31,
};
const surface = { halfSizeMm: new Vector2(15, 15), centreMm: new Vector2() };

function compileShader(recipe, mapping = "radial") {
  const material = compileMaterial(recipe, surface, mapping);
  const shader = {
    uniforms: {},
    vertexShader: ShaderLib.physical.vertexShader,
    fragmentShader: ShaderLib.physical.fragmentShader,
  };
  material.onBeforeCompile(shader, null);
  return { material, shader };
}

test("patina pattern strength validates, defaults old v1 recipes, and is profile-migrated", () => {
  const parsed = materialRecipeSchema.parse(base);
  assert.equal(parsed.patinaPatternStrength, 1);
  for (const finish of WINC_FINISHES) {
    assert.equal(materialRecipeSchema.parse(wincFinishAssignment(finish).recipe).patinaPatternStrength, 1, `${finish.id} Reset/start recipe keeps the legacy pattern`);
  }
  assert.throws(() => materialRecipeSchema.parse({ ...parsed, patinaPatternStrength: -0.01 }));
  assert.throws(() => materialRecipeSchema.parse({ ...parsed, patinaPatternStrength: 1.01 }));
  assert.equal(isParameterActive("patinaPatternStrength", parsed), true);
  assert.equal(isParameterActive("patinaPatternStrength", { ...parsed, oxideCoverage: 0 }), false);
  const oldProfile = parseWincCalibrationProfiles(JSON.stringify({
    version: 1,
    finishes: { "WINC-ANTIQUE-BRASS": { recipe: base } },
  }))["WINC-ANTIQUE-BRASS"];
  assert.equal(oldProfile.patinaPatternStrength, 1);
  for (const mapping of ["planar", "radial", "cylinder", "volume"]) {
    assert.equal(supportsCalibrationParameter("patinaPatternStrength", mapping), true);
  }
  assert.equal(supportsCalibrationParameter("patinaPatternStrength", "fallback"), false);
});

test("default strength preserves shader source and cache key byte-for-byte", () => {
  const implicit = compileShader(base, "radial");
  const explicit = compileShader({ ...base, patinaPatternStrength: 1 }, "radial");
  assert.equal(implicit.shader.vertexShader, explicit.shader.vertexShader);
  assert.equal(implicit.shader.fragmentShader, explicit.shader.fragmentShader);
  assert.deepEqual(Object.keys(implicit.shader.uniforms).sort(), Object.keys(explicit.shader.uniforms).sort());
  assert.equal(implicit.material.customProgramCacheKey(), explicit.material.customProgramCacheKey());
  assert.equal(implicit.shader.fragmentShader.includes("g1PatinaPatternStrength"), false);
  implicit.material.dispose();
  explicit.material.dispose();
});

test("reduced strength keeps coverage and the independent edge term in linear and soft paths", () => {
  for (const [mapping, mode] of [["radial", "linearBlend"], ["planar", "softCoverage"], ["volume", "softCoverage"], ["cylinder", "linearBlend"]]) {
    const compiled = compileShader({ ...base, patinaMode: mode, patinaPatternStrength: 0 }, mapping);
    const source = compiled.shader.fragmentShader;
    if (mapping === "volume" || mapping === "cylinder") {
      if (mode === "softCoverage") assert.match(source, /mix\(r5Coverage, r5EdgePatternMask, r5Edge \* r5IsCylinder \* r5PatternEdgeShare\)/);
      else assert.match(source, /r5Coverage \* mix\(1\.0, r5AxialRim, r5Edge \* r5IsCylinder \* r5PatternEdgeShare\)/);
      assert.match(source, /r5PatinaPatternStrength/);
      assert.equal(compiled.shader.uniforms.r5PatinaPatternStrength.value, 0);
    }
    if (mapping === "radial" || mapping === "planar") {
      if (mode === "softCoverage") assert.match(source, /mix\(g1Coverage, g1EdgePatternMask, g1Edge \* g1PatternEdgeShare\)/);
      else assert.match(source, /g1Coverage \* mix\(1\.0, g1Rim, g1Edge \* g1PatternEdgeShare\)/);
      assert.match(source, /g1PatinaPatternStrength/);
      assert.equal(compiled.shader.uniforms.g1PatinaPatternStrength.value, 0);
    }
    assert.equal((mapping === "volume" || mapping === "cylinder" ? compiled.shader.uniforms.r5Coverage : compiled.shader.uniforms.g1Coverage).value, 0.42);
    assert.equal(compiled.material.customProgramCacheKey().includes("patina-pattern-v1"), true);
    compiled.material.dispose();
  }
});

test("mid strength is bound as a uniform and blends the existing stochastic mask", () => {
  const compiled = compileShader({ ...base, patinaMode: "softCoverage", patinaPatternStrength: 0.25 }, "radial");
  assert.equal(compiled.shader.uniforms.g1PatinaPatternStrength.value, 0.25);
  assert.match(compiled.shader.fragmentShader, /mix\(g1PatternlessMask, g1LegacyPatternMask, g1PatinaPatternStrength\)/);
  compiled.material.dispose();
  const volume = compileShader({ ...base, patinaMode: "softCoverage", patinaPatternStrength: 0.25 }, "volume");
  assert.equal(volume.shader.uniforms.r5PatinaPatternStrength.value, 0.25);
  assert.match(volume.shader.fragmentShader, /mix\(r5PatternlessMask, r5LegacyPatternMask, r5PatinaPatternStrength\)/);
  volume.material.dispose();
});
