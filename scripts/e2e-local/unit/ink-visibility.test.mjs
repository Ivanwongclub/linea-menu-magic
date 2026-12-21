import test from "node:test";
import assert from "node:assert/strict";
import { BoxGeometry } from "three";
import { enclosedInk } from "../../../src/features/editor/lib/inkVisibility.ts";
import { fitsFace, fitLayer } from "../../../src/features/editor/lib/faceSafety.ts";
import { newLogoLayer } from "../../../src/features/editor/lib/recipe.ts";
import { projection } from "../../../src/features/editor/lib/surfaceTrial.ts";

function pocket() {
  const map = projection([new BoxGeometry(24, 16, 2)], [12])("front");
  const n = map.size;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    if (Math.hypot(x - n/2, y - n/2) < n * .10) map.depth[y*n+x] -= n*.25;
  }
  return map;
}

test("deep ink pockets prefer a lit placement at the same size without bypassing part restrictions", () => {
  const map = pocket();
  const logo = newLogoLayer("new", 24, 1.25);
  logo.content.width_mm = .8;
  logo.relief.type = "printed";
  const m = (map.size - 1) / 2;
  assert.equal(enclosedInk(map, Math.round(m), Math.round(m)), true);
  const best = fitLayer(map, logo, undefined, .5, 1, 0, true);
  assert.ok(fitsFace(map, best, undefined, .5, 0));
  assert.equal(best.content.width_mm, logo.content.width_mm);
  const choices = [];
  assert.deepEqual(fitLayer(map, logo, undefined, .5, 1, 0, true, choices), best);
  assert.deepEqual(choices[0], best);
  const {x,y} = best.placement.centre_mm;
  assert.equal(enclosedInk(map, Math.round(m+x*map.scale), Math.round(m+y*map.scale)), false);
  assert.equal(fitLayer(map, logo, undefined, .5, 1, 1, true), null);
  const closed = {...map, cells:new Float32Array(map.cells.length)};
  assert.equal(fitLayer(closed, logo, undefined, .5, 1, undefined, true), null);
});

test("a restricted pocket can retain a safe fallback and missing depth never counts as a wall", () => {
  const map = pocket(), n = map.size;
  const logo = newLogoLayer("mark", 24, 1);
  logo.relief.type = "printed";
  logo.content.width_mm = .7;
  for (let k = 0; k < n*n; k++) {
    if (Math.hypot(k%n-n/2, Math.floor(k/n)-n/2) > n*.06) map.cells[k] = 0;
  }
  const fit = fitLayer(map, logo, undefined, .4, 1, 0, true);
  assert.ok(fit && fitsFace(map, fit, undefined, .4, 0));
  map.owner.fill(-1);
  assert.equal(enclosedInk(map, Math.floor(n/2), Math.floor(n/2)), false);
});
