import assert from "node:assert/strict";
import test from "node:test";
import { materialAssignmentSchema, materialRecipeSchema } from "../../../src/features/editor/lib/materials/recipe.ts";
import { Vector2 } from "three";
import { compileMaterial } from "../../../src/features/editor/lib/materials/compileMaterial.ts";
import { METAL_F0 } from "../../../src/features/finishes/metalReflectance.ts";
import { WINC_FINISHES, wincFinishAssignment, wincGrooveStrengthToDepthMm, wincRecipeLimitations } from "../../../src/features/editor/pages/wincRecipes.ts";
import { clearWincCalibrationProfile, WINC_CALIBRATION_PROFILE_STORAGE_KEY, parseWincCalibrationProfiles, parseWincCalibrationStandardTones, saveWincCalibrationProfileWithStandardTone, serializeWincCalibrationProfiles } from "../../../src/features/editor/pages/calibrationRecipeProfiles.ts";

const EXPECTED = [
  ["Shiny Light Gold", "#E6C27A", 0.15, 0.10, 0, 0.05, 0],
  ["Bright Nickel", "#D8D8D6", 0.12, 0.10, 0, 0.05, 0],
  ["Gunmetal", "#3E4145", 0.22, 0.15, 0, 0.08, 0.05],
  ["Rose Gold", "#E0A387", 0.16, 0.10, 0, 0.05, 0],
  ["Antique Brass", "#7A6338", 0.48, 0.45, 90, 0.40, 0.65],
  ["Antique Copper", "#573629", 0.36, 0.64, 150, 0.50, 0.44],
  ["Antique Silver", "#8E9091", 0.45, 0.40, 80, 0.35, 0.60],
  ["Brushed Nickel", "#C4C5C4", 0.32, 0.75, 180, 0.45, 0.05],
  ["Matt Black", "#222325", 0.68, 0.10, 0, 0.15, 0],
  ["Pearl Nickel", "#BFC1C2", 0.42, 0.20, 30, 0.15, 0],
];

test("Lab exposes the ten exact owner-provided WINC starting recipes", () => {
  assert.equal(WINC_FINISHES.length, 10);
  assert.deepEqual(WINC_FINISHES.map(({ name, hex, roughness, anisotropy, ringDegrees, grooveStrength, age }) =>
    [name, hex, roughness, anisotropy, ringDegrees, grooveStrength, age]), EXPECTED);
});

test("every WINC starting recipe preserves identity and contains only common Lab tuning defaults", () => {
  for (const finish of WINC_FINISHES) {
    const assignment = materialAssignmentSchema.parse(wincFinishAssignment(finish));
    assert.equal(assignment.kind, "custom");
    assert.equal(assignment.sourcePresetId, `winc:${finish.id.toLowerCase().replace(/^winc-/, "")}`);
    assert.equal("cycCode" in assignment, false);
    assert.equal(assignment.recipe.baseColour, finish.metalFamily ? "#FFFFFF" : finish.hex);
    assert.equal(assignment.recipe.tone, 0);
    assert.equal(assignment.recipe.grainStrength, 0);
    assert.equal(assignment.recipe.microRoughness, 0);
    assert.equal(assignment.recipe.brushMode, "linear");
    assert.equal(assignment.recipe.patinaMode, "softCoverage");
    assert.equal(assignment.recipe.patinaMask, "uniform");
    assert.equal(assignment.recipe.patinaSpread, 0.3);
    assert.equal(assignment.recipe.roughness, finish.roughness);
    assert.equal(assignment.recipe.anisotropy, finish.anisotropy);
    assert.equal(assignment.recipe.brushAngle, finish.ringDegrees);
    assert.ok(Math.abs(assignment.recipe.grooveDepth - finish.grooveStrength * 0.1) < 1e-12);
    assert.equal(assignment.recipe.oxideCoverage, finish.age);
    assert.equal(assignment.recipe.patinaDetail, 0, "new oxidation detail defaults off for every owner starting recipe");
    assert.equal(assignment.recipe.patinaMorphology, 0, "new oxidation morphology defaults off for every owner starting recipe");
    assert.equal(assignment.recipe.patinaMorphologyScale, 1, "new frequency control defaults to the owner-era morphology scale");
    assert.equal(assignment.recipe.patinaFieldModel, "organic", "the shared WINC Lab renderer explicitly selects its packed organic field");
    if (finish.metalFamily) assert.ok(assignment.recipe.conductorF0);
    const validatedRecipe = materialRecipeSchema.parse(assignment.recipe);
    assert.deepEqual(validatedRecipe, assignment.recipe);
  }
  const nickel = wincFinishAssignment(WINC_FINISHES.find(({ name }) => name === "Brushed Nickel"));
  assert.deepEqual(nickel.recipe.conductorF0, METAL_F0.nickel);
  assert.ok(wincRecipeLimitations(WINC_FINISHES[0]).some(note => /editable in Material & Finish Lab and saved per finish in this browser/.test(note)));
});

test("Lab-only oxidation controls round-trip without changing owner starting recipes", () => {
  const owner = wincFinishAssignment(WINC_FINISHES.find(finish => finish.name === "Antique Brass")).recipe;
  assert.equal(owner.patinaEdgeWidthMm, undefined);
  assert.equal(owner.patinaPatchContribution, undefined);
  const legacyRaw = serializeWincCalibrationProfiles({ ["WINC-ANTIQUE-BRASS"]: owner });
  const legacy = parseWincCalibrationProfiles(legacyRaw)["WINC-ANTIQUE-BRASS"];
  assert.equal(legacy.patinaEdgeWidthMm, undefined);
  assert.equal(legacy.patinaPatchContribution, undefined);
  assert.equal(legacy.patinaMorphology, 0, "the unedited starting recipe keeps morphology disabled");
  assert.equal(legacy.patinaFieldModel, "organic", "newly serialized WINC Lab profiles preserve their explicit field model");
  const oldProfileRecipe = { ...owner };
  delete oldProfileRecipe.patinaFieldModel;
  delete oldProfileRecipe.patinaMode;
  delete oldProfileRecipe.patinaDetail;
  delete oldProfileRecipe.patinaMorphology;
  delete oldProfileRecipe.patinaMorphologyScale;
  const oldProfile = parseWincCalibrationProfiles(JSON.stringify({ version: 1, finishes: { ["WINC-ANTIQUE-BRASS"]: { recipe: oldProfileRecipe } } }))["WINC-ANTIQUE-BRASS"];
  assert.equal(oldProfile.patinaFieldModel, "legacy", "profiles written before organic Lab fields keep the original G1 oxide channel");
  const profileFromOrganicEngine = { ...owner };
  delete profileFromOrganicEngine.patinaFieldModel;
  const migratedProfile = parseWincCalibrationProfiles(JSON.stringify({ version: 1, finishes: { ["WINC-ANTIQUE-BRASS"]: { recipe: profileFromOrganicEngine } } }))["WINC-ANTIQUE-BRASS"];
  assert.equal(migratedProfile.patinaFieldModel, "organic", "older profile envelopes with organic Lab fields retain the field they were authored against");
  const candidate = materialRecipeSchema.parse({ ...owner, patinaEdgeWidthMm: 0.75, patinaPatchContribution: 0.1 });
  const tuned = materialRecipeSchema.parse({ ...candidate, patinaDetail: 0.42, patinaMorphology: 0.72, patinaMorphologyScale: 8, patinaBoundarySoftness: 0.04, patinaMaterialBlend: 0.85, patinaRoughness: 0.78, patinaReflectanceRetention: 0.65 });
  const raw = serializeWincCalibrationProfiles({ ["WINC-ANTIQUE-BRASS"]: tuned });
  const restored = parseWincCalibrationProfiles(raw)["WINC-ANTIQUE-BRASS"];
  assert.equal(restored.patinaDetail, 0.42, "oxidation detail is saved in the per-finish Lab profile");
  assert.equal(restored.patinaFieldModel, "organic", "the selected patina field algorithm persists with user tuning");
  assert.equal(restored.patinaEdgeWidthMm, 0.75);
  assert.equal(restored.patinaPatchContribution, 0.1);
  assert.equal(restored.patinaMorphology, 0.72, "morphology is saved and restored in the per-finish profile");
  assert.equal(restored.patinaMorphologyScale, 8, "expanded organic pattern frequency is saved and restored in the per-finish profile");
  assert.equal(restored.patinaBoundarySoftness, 0.04, "boundary softness is saved and restored in the per-finish profile");
  assert.equal(restored.patinaMaterialBlend, 0.85, "oxide material blend is saved and restored in the per-finish profile");
  assert.equal(restored.patinaRoughness, 0.78, "oxide roughness is saved and restored in the per-finish profile");
  assert.equal(restored.patinaReflectanceRetention, 0.65, "conductor reflectance retention is saved and restored in the per-finish profile");
  assert.equal(owner.oxideCoverage, 0.65);
  assert.equal(owner.patinaMask, "uniform");
  assert.equal(owner.patinaDetail, 0);
  assert.equal(owner.patinaMorphology, 0);
  assert.equal(owner.patinaReflectanceRetention, 0, "the owner start remains on the original oxide reflection behavior");
  assert.equal(owner.patinaRoughness, undefined, "the owner start keeps the oxide-specific roughness override disabled");
});

test("the shared material compiler still binds conductor F0 independently of chart HEX", () => {
  const finish = WINC_FINISHES.find(({ name }) => name === "Bright Nickel");
  const recipe = wincFinishAssignment(finish).recipe;
  const material = compileMaterial(recipe, { halfSizeMm: new Vector2(15, 15), centreMm: new Vector2() });
  assert.deepEqual(recipe.conductorF0, METAL_F0.nickel);
  assert.deepEqual(material.color.toArray(), METAL_F0.nickel);
  material.dispose();
});

test("versioned calibration profiles roundtrip and reject malformed or unknown entries", () => {
  const recipe = { ...wincFinishAssignment(WINC_FINISHES[0]).recipe, tone: 0.22, baseColour: "#B7AA90" };
  const raw = serializeWincCalibrationProfiles({ [WINC_FINISHES[0].id]: recipe, "NOT-A-WINC-FINISH": recipe });
  const parsed = parseWincCalibrationProfiles(raw);
  assert.equal(JSON.stringify(parsed[WINC_FINISHES[0].id]), JSON.stringify(materialRecipeSchema.parse(recipe)));
  assert.equal(parsed["NOT-A-WINC-FINISH"], undefined);
  assert.deepEqual(parseWincCalibrationProfiles("not-json"), {});
  assert.deepEqual(parseWincCalibrationProfiles(JSON.stringify({ version: 2, finishes: {} })), {});
  assert.deepEqual(parseWincCalibrationProfiles(JSON.stringify({ version: 1, finishes: { [WINC_FINISHES[0].id]: { recipe: { ...recipe, roughness: 99 } } } })), {});
});

test("saved Lab standard tones roundtrip independently and old profiles fall back to recipe tone", () => {
  const finishId = WINC_FINISHES[0].id;
  const recipe = materialRecipeSchema.parse({ ...wincFinishAssignment(WINC_FINISHES[0]).recipe, tone: 0.22 });
  const raw = serializeWincCalibrationProfiles({ [finishId]: recipe }, { [finishId]: 0.2 });
  assert.equal(parseWincCalibrationStandardTones(raw)[finishId], 0.2);
  assert.equal(parseWincCalibrationProfiles(raw)[finishId].tone, 0.22, "the current variant stays separate from the saved standard");
  const legacyRaw = serializeWincCalibrationProfiles({ [finishId]: recipe });
  assert.deepEqual(parseWincCalibrationStandardTones(legacyRaw), {}, "older profiles do not gain a fabricated standard tone");
  assert.deepEqual(parseWincCalibrationStandardTones(JSON.stringify({ version: 1, finishes: { [finishId]: { recipe, standardTone: 9 } } })), {});
});

test("clearing a default finish profile preserves other finishes' saved tone standards", () => {
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const storageValues = new Map();
  const localStorage = {
    getItem(key) { return storageValues.get(key) ?? null; },
    setItem(key, value) { storageValues.set(key, String(value)); },
  };
  Object.defineProperty(globalThis, "window", { configurable: true, value: { localStorage } });
  try {
    const goldId = WINC_FINISHES[0].id;
    const nickelId = WINC_FINISHES[1].id;
    const goldRecipe = materialRecipeSchema.parse({ ...wincFinishAssignment(WINC_FINISHES[0]).recipe, tone: 0.05 });
    const nickelRecipe = materialRecipeSchema.parse({ ...wincFinishAssignment(WINC_FINISHES[1]).recipe, tone: -0.05 });
    saveWincCalibrationProfileWithStandardTone(goldId, goldRecipe, 0);
    // Selecting an unedited finish causes the Lab to clear its empty profile.
    clearWincCalibrationProfile(nickelId);
    let raw = localStorage.getItem(WINC_CALIBRATION_PROFILE_STORAGE_KEY);
    assert.equal(parseWincCalibrationProfiles(raw)[goldId].tone, 0.05);
    assert.equal(parseWincCalibrationStandardTones(raw)[goldId], 0);

    saveWincCalibrationProfileWithStandardTone(nickelId, nickelRecipe, 0);
    clearWincCalibrationProfile(goldId);
    raw = localStorage.getItem(WINC_CALIBRATION_PROFILE_STORAGE_KEY);
    assert.equal(parseWincCalibrationProfiles(raw)[goldId], undefined);
    assert.equal(parseWincCalibrationProfiles(raw)[nickelId].tone, -0.05);
    assert.equal(parseWincCalibrationStandardTones(raw)[nickelId], 0);
  } finally {
    if (previousWindow) Object.defineProperty(globalThis, "window", previousWindow);
    else delete globalThis.window;
  }
});

test("WINC Grv maps normalized strength to bounded physical groove depth", () => {
  assert.ok(Math.abs(wincGrooveStrengthToDepthMm(0.05) - 0.005) < 1e-12);
  assert.ok(Math.abs(wincGrooveStrengthToDepthMm(0.5) - 0.05) < 1e-12);
  assert.equal(wincGrooveStrengthToDepthMm(1), 0.1);
  assert.throws(() => wincGrooveStrengthToDepthMm(1.01), RangeError);
});
