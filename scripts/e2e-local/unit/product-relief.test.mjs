import { test } from "node:test";
import assert from "node:assert/strict";
import { PlaneGeometry, ShaderLib, Vector2 } from "three";
import { productRelief } from "../../../src/features/editor/lib/materials/productRelief.ts";
import { compileMaterial } from "../../../src/features/editor/lib/materials/compileMaterial.ts";
import { materialRecipeSchema } from "../../../src/features/editor/lib/materials/recipe.ts";
import { readFileSync } from "node:fs";

const pack = JSON.parse(readFileSync(new URL("../../../docs/project/WINC-10.json", import.meta.url)));
const brass = pack.finishes["WINC-ANTIQUE-BRASS"].recipe;

test("signed relief follows a groove and ridge across projection axes, independent of indexing", () => {
  const plane = new PlaneGeometry(15, 15, 150, 1);
  const pos = plane.getAttribute("position");
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    pos.setZ(i, Math.abs(x + 2) < 0.15 ? -0.2 : Math.abs(x - 2) < 0.15 ? 0.2 : 0);
  }
  for (const [axis, mesh] of [[2, plane], [0, plane.toNonIndexed().rotateY(Math.PI / 2)]]) {
    const { texture, scale } = productRelief([mesh], 15);
    const { width, data } = texture.image;
    const sample = (x, side = 0) => {
      const offset = Math.round(x * scale * width);
      const u = width / 2 + (axis === 2 ? offset : 0);
      const v = width / 2 - (axis === 0 ? offset : 0);
      return data[4 * (((2 * axis + side) * width + v) * width + u)];
    };
    assert.equal(sample(0), 128);
    assert.ok(sample(-2) > 160);
    assert.ok(sample(2) < 96);
    assert.ok(sample(2, 1) > 160);
    texture.dispose();
    mesh.dispose();
  }
});

test("ageing relief is opt-in, bounded, and only compiled for a mapped product with oxide", () => {
  for (const key of ["ridgeWear", "recessOxidation", "recessShadow"]) {
    for (const value of [-0.1, 1.1, NaN]) assert.equal(materialRecipeSchema.safeParse({ ...brass, [key]: value }).success, false);
  }
  const mesh = new PlaneGeometry();
  const map = productRelief([mesh], 1);
  const recipe = { ...brass, recessOxidation: 0.6, ridgeWear: 0.4 };
  const surface = { centreMm: new Vector2(), halfSizeMm: new Vector2(1, 1) };
  const keys = [];
  for (const [input, relief, active] of [[recipe, map, true], [recipe, undefined, false],
    [{ ...recipe, oxideCoverage: 0 }, map, false], [{ ...recipe, recessOxidation: 0, ridgeWear: 0 }, map, false]]) {
    const mat = compileMaterial(input, surface, "volume", relief);
    const shader = { ...ShaderLib.physical, uniforms: {} };
    mat.onBeforeCompile(shader);
    assert.equal(shader.fragmentShader.includes("localRelief("), active);
    if (active) {
      assert.equal(shader.uniforms.reliefMap.value, map.texture);
      assert.equal(shader.uniforms.ridgeWear.value, 0.4);
      assert.equal(shader.uniforms.recessOxidation.value, 0.6);
    }
    keys.push(mat.customProgramCacheKey());
    mat.dispose();
  }
  assert.notEqual(keys[0], keys[1]);
  mesh.dispose();
  map.texture.dispose();
});

test("recess shadow is adjustable on clean metal without activating ageing", () => {
  const mesh = new PlaneGeometry();
  const map = productRelief([mesh], 1);
  const surface = { centreMm: new Vector2(), halfSizeMm: new Vector2(1, 1) };
  for (const recessShadow of [undefined, 0, 0.15, 0.7]) {
    const material = compileMaterial({
      ...brass, oxideCoverage: 0, ridgeWear: 1, recessOxidation: 1, recessShadow,
    }, surface, "volume", map);
    const shader = { ...ShaderLib.physical, uniforms: {} };
    material.onBeforeCompile(shader);
    if (recessShadow) {
      assert.equal(shader.uniforms.recessShadow.value, recessShadow);
      assert.equal(shader.uniforms.ridgeWear.value, 0);
      assert.equal(shader.uniforms.recessOxidation.value, 0);
      assert.match(shader.fragmentShader, /cavity = recessShadow/);
    } else {
      assert.equal(shader.uniforms.reliefMap, undefined);
    }
    material.dispose();
  }
  mesh.dispose();
  map.texture.dispose();
});
