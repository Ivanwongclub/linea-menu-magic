import { test } from "node:test";
import assert from "node:assert/strict";
import { cylinderFixture, periodicPitch, prepareVolumeFixture } from "../../../src/features/editor/lib/materials/curvedFixture.ts";
import { MATERIAL_PARAMETERS, materialRecipeSchema } from "../../../src/features/editor/lib/materials/recipe.ts";
import { calibrationMappingForGeometry, resolveCalibrationRecipe, supportsCalibrationParameter } from "../../../src/features/editor/pages/calibrationMapping.ts";
import { SphereGeometry } from "three";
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
test("volume fixture preserves source and physical positions",()=>{
 const s=new SphereGeometry(15); const g=prepareVolumeFixture(s);
 assert.equal(s.hasAttribute("g1ProductMm"),false);
 assert.deepEqual(g.getAttribute("g1ProductMm").array,s.getAttribute("position").array);
 g.dispose(); s.dispose();
});
test("calibration controls expose only parameters bound to each surface mapping", () => {
  assert.equal(calibrationMappingForGeometry("disc"), "planar");
  assert.equal(calibrationMappingForGeometry("cylinder"), "cylinder");
  assert.equal(calibrationMappingForGeometry("sphere"), "volume");
  assert.equal(calibrationMappingForGeometry("product"), "fallback");
  assert.equal(supportsCalibrationParameter("brushAngle", "cylinder"), false);
  assert.equal(supportsCalibrationParameter("grainStrength", "cylinder"), false);
  assert.equal(supportsCalibrationParameter("grainStrength", "volume"), true);
  assert.equal(supportsCalibrationParameter("oxideCoverage", "volume"), false);
  assert.equal(supportsCalibrationParameter("grooveDepth", "fallback"), false);
});
test("unsupported fixture effects are neutralized for preview without mutating the saved recipe", () => {
  const circle = { ...recipe, brushMode: "circular" };
  const cylinder = resolveCalibrationRecipe(circle, "cylinder", 0.081);
  assert.equal(circle.brushMode, "circular");
  assert.equal(cylinder.brushMode, "off");
  assert.equal(cylinder.brushAngle, 90);
  assert.equal(cylinder.groovePitch, 0.081);
  assert.equal(cylinder.grainStrength, 0);
  assert.equal(cylinder.oxideCoverage, 0);

  const sphere = resolveCalibrationRecipe({ ...recipe, grainStrength: 0.25 }, "volume");
  assert.equal(sphere.brushMode, "off");
  assert.equal(sphere.grainStrength, 0.25);
  assert.equal(sphere.oxideCoverage, 0);
});
