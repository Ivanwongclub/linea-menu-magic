import { test } from "node:test";
import assert from "node:assert/strict";
import { BufferAttribute, LinearMipmapLinearFilter, Matrix4, NoColorSpace, PlaneGeometry, BoxGeometry, Vector2, REVISION } from "three";
import { METAL_F0 } from "../../../src/features/finishes/metalReflectance.ts";
import { gamutMapOklab, hexToLinear, interpolateColour, linearToHex, linearToOklab, oklabToLinear, srgbToLinear, linearToSrgb } from "../../../src/features/editor/lib/materials/colour.ts";
import { compileMaterial } from "../../../src/features/editor/lib/materials/compileMaterial.ts";
import { acquireField, generateField } from "../../../src/features/editor/lib/materials/fieldTexture.ts";
import { prepareMaterialSurface } from "../../../src/features/editor/lib/materials/surfaceFrame.ts";
import { applyCustom, isParameterActive, materialAssignmentSchema, materialRecipeSchema } from "../../../src/features/editor/lib/materials/recipe.ts";

const recipe = {
  schemaVersion: 1, baseColour: "#805039", secondaryColour: "#23130F", tone: 0,
  metalness: 1, roughness: 0.4, anisotropy: 0.75, brushMode: "circular", brushAngle: 0,
  brushOrigin: [0, 0], groovePitch: 0.08, grooveDepth: 0.003, grainSize: 0.12,
  grainStrength: 0.2, oxideCoverage: 0.2, oxideOrigin: [0, 0], patinaSpread: 0.3,
  patinaMask: "edge", clearcoat: 0, coatRoughness: 0.15, seed: 31,
};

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
  for (const invalid of [null, {}, { schemaVersion: 2 }, { brushOrigin: null }, { brushOrigin: [1, 2, 3] },
    { oxideOrigin: [Infinity, 0] }, { baseColour: "#abc" }, { seed: 0.1 }, { seed: 4294967296 },
    { grooveDepth: 0.11 }, { grainSize: "0.08" }, { roughness: NaN }, { textureUrl: "foo" }]) {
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
  assert.equal(isParameterActive("coatRoughness", recipe), false);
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

test("G1 packed fields are deterministic and dispose once after the last compiled material", async () => {
  assert.equal(REVISION, "162");
  assert.deepEqual(generateField(31), generateField(31));
  assert.notDeepEqual(generateField(31), generateField(32));
  const surface = { halfSizeMm: new Vector2(15, 9), centreMm: new Vector2() };
  const first = compileMaterial(recipe, surface);
  const second = compileMaterial({ ...recipe, brushOrigin: [6, 4] }, surface);
  const backing = acquireField(recipe.seed);
  let disposed = 0;
  backing.texture.addEventListener("dispose", () => disposed++);
  assert.equal(backing.texture.colorSpace, NoColorSpace);
  assert.equal(backing.texture.minFilter, LinearMipmapLinearFilter);
  assert.equal(backing.texture.generateMipmaps, true);
  assert.deepEqual(first.color.toArray(), hexToLinear(recipe.baseColour));
  const vertexShader = "#include <common>\n#include <begin_vertex>";
  const fragmentShader = ["common", "color_fragment", "roughnessmap_fragment", "metalnessmap_fragment",
    "normal_fragment_begin", "normal_fragment_maps", "lights_physical_fragment"].map((chunk) => `#include <${chunk}>`).join("\n");
  const shader = () => ({ uniforms: {}, vertexShader, fragmentShader });
  const a = shader();
  const b = shader();
  first.onBeforeCompile(a);
  second.onBeforeCompile(b);
  assert.equal(a.uniforms.g1Field.value, backing.texture);
  assert.equal(a.uniforms.g1Field.value, b.uniforms.g1Field.value);
  assert.deepEqual(a.uniforms.g1OxideOrigin.value, b.uniforms.g1OxideOrigin.value);
  assert.notDeepEqual(a.uniforms.g1BrushOrigin.value, b.uniforms.g1BrushOrigin.value);
  assert.match(a.fragmentShader, /0.5 \* g1Depth/);
  assert.match(a.fragmentShader, /fwidth\(g1Distance\)/);
  assert.match(a.fragmentShader, /material\.alphaT/);
  backing.release();
  first.dispose();
  first.dispose();
  assert.equal(disposed, 0);
  second.dispose();
  const replacement = acquireField(recipe.seed);
  await Promise.resolve();
  assert.equal(replacement.texture, backing.texture);
  assert.equal(disposed, 0);
  replacement.release();
  await Promise.resolve();
  assert.equal(disposed, 1);
  const retaken = acquireField(recipe.seed);
  assert.notEqual(retaken.texture, backing.texture);
  retaken.release();
});

 test("G1 conductor F0 is independent of neutral tint", () => {
  const surface = { halfSizeMm: new Vector2(15, 9), centreMm: new Vector2() };
  const f0 = [0.955, 0.638, 0.538];
  const material = compileMaterial({ ...recipe, conductorF0: f0, baseColour: "#FFFFFF", tone: 0 }, surface);
  assert.deepEqual(material.color.toArray(), f0);
  material.dispose();
});

test("G1-R4B validates and binds dielectric IOR and native thin-film parameters", () => {
  const surface = { halfSizeMm: new Vector2(15, 9), centreMm: new Vector2() };
  const dielectric = { ...recipe, metalness: 0, ior: 1.46, pearlAmount: 0.15, pearlIor: 1.3, pearlThickness: 250 };
  const material = compileMaterial(dielectric, surface);
  assert.equal(material.ior, 1.46);
  assert.equal(material.iridescence, 0.15);
  assert.equal(material.iridescenceIOR, 1.3);
  assert.deepEqual(material.iridescenceThicknessRange, [250, 250]);
  material.dispose();

  const conductor = compileMaterial({ ...dielectric, metalness: 1 }, surface);
  assert.equal(conductor.iridescence, 0);
  conductor.dispose();
  assert.equal(isParameterActive("ior", recipe), false);
  assert.equal(isParameterActive("ior", dielectric), true);
  assert.equal(isParameterActive("pearlThickness", { ...dielectric, pearlAmount: 0 }), false);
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
