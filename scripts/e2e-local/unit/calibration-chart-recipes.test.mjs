import assert from "node:assert/strict";
import test from "node:test";
import { BASE_FAMILY, METAL_F0 } from "../../../src/features/finishes/metalReflectance.ts";
import { COPPER_CODE, COPPER_STANDARD } from "../../../src/features/editor/lib/materials/copperFixture.ts";
import { REPRESENTATIVE_PRESETS } from "../../../src/features/editor/lib/materials/representativePresets.ts";
import { materialAssignmentSchema } from "../../../src/features/editor/lib/materials/recipe.ts";
import { CALIBRATION_AXES } from "../../../src/features/editor/pages/calibrationAxes.ts";
import { calibrationCatalogue } from "../../../src/features/editor/pages/calibrationCatalogue.ts";
import { calibrationLimitations, calibrationStarter } from "../../../src/features/editor/pages/chartCalibration.ts";

test("all 135 chart identities have an editable, explicitly custom digital starting recipe", () => {
  assert.equal(calibrationCatalogue.length, 135);
  assert.deepEqual(Object.keys(CALIBRATION_AXES).sort(), calibrationCatalogue.map(({ code }) => code).sort());

  for (const finish of calibrationCatalogue) {
    const assignment = materialAssignmentSchema.parse(calibrationStarter(finish));
    assert.equal(assignment.kind, "custom", finish.code);
    assert.equal(assignment.sourceFinishCode, finish.code, finish.code);
    assert.equal("cycCode" in assignment, false, finish.code);
    assert.equal(assignment.recipe.seed, Number(finish.code.slice(-4)), finish.code);
    assert.ok(assignment.recipe.baseColour.startsWith("#"), finish.code);
  }
});

test("chart swatches remain separate from conductor F0 and factory chart axes", () => {
  const nickel = calibrationStarter(calibrationCatalogue.find(({ code }) => code === "CYC-0002"));
  assert.deepEqual(nickel.recipe.conductorF0, METAL_F0[BASE_FAMILY.NICKEL.metal]);

  const copper = calibrationStarter(calibrationCatalogue.find(({ code }) => code === "CYC-0031"));
  assert.deepEqual(copper.recipe.conductorF0, METAL_F0.copper);
  assert.notEqual(copper.recipe.baseColour, calibrationCatalogue.find(({ code }) => code === "CYC-0031").hex);
});

test("painted, layered and incomplete chart rows disclose unsupported optical effects", () => {
  const coatedMetal = calibrationStarter(calibrationCatalogue.find(({ code }) => code === "CYC-0027"));
  assert.equal(coatedMetal.recipe.metalness, 1);
  assert.ok(coatedMetal.recipe.conductorF0);
  assert.equal(coatedMetal.recipe.clearcoat, 0);

  const fluorescent = calibrationCatalogue.find(({ code }) => code === "CYC-0124");
  const fluorescentRecipe = calibrationStarter(fluorescent);
  assert.equal(fluorescentRecipe.recipe.metalness, 0);
  assert.ok(calibrationLimitations(fluorescent).some((item) => item.includes("Fluorescence/emission")));

  const patterned = calibrationCatalogue.find(({ code }) => code === "CYC-0115");
  assert.ok(calibrationLimitations(patterned).some((item) => item.includes("GRADIENT pattern")));
});

test("the accepted CYC-0031 calibration identity and recipe remain unchanged", () => {
  assert.equal(COPPER_STANDARD.kind, "standard");
  assert.equal(COPPER_STANDARD.cycCode, COPPER_CODE);
  assert.equal(REPRESENTATIVE_PRESETS[COPPER_CODE], COPPER_STANDARD);
});

test("the experimental Pearl White start enables visible dielectric thin-film response", () => {
  const pearl = materialAssignmentSchema.parse(REPRESENTATIVE_PRESETS["CYC-0109"]);
  assert.equal(pearl.kind, "standard");
  assert.equal(pearl.cycCode, "CYC-0109");
  assert.equal(pearl.recipe.metalness, 0);
  assert.equal(pearl.recipe.pearlAmount, 0.8);
  assert.equal(pearl.recipe.pearlIor, 1.3);
  assert.equal(pearl.recipe.pearlThickness, 500);
});

test("factory oxide rows use the shared procedural patina as explicitly custom starts", () => {
  for (const code of ["CYC-0054", "CYC-0073", "CYC-0133"]) {
    const finish = calibrationCatalogue.find(({ code: finishCode }) => finishCode === code);
    const assignment = materialAssignmentSchema.parse(calibrationStarter(finish));
    assert.equal(assignment.kind, "custom", code);
    assert.equal(assignment.sourceFinishCode, code);
    assert.equal("cycCode" in assignment, false, code);
    assert.equal(assignment.recipe.oxideCoverage, 0.8, code);
    assert.equal(assignment.recipe.patinaMask, "uniform", code);
    assert.ok(calibrationLimitations(finish).some((item) => item.includes("shared procedural patina")), code);
    assert.ok(calibrationLimitations(finish).some((item) => item.includes("unqualified")), code);
  }
});
