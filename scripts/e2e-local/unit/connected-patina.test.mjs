import assert from "node:assert/strict";
import test from "node:test";
import { LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, Vector2 } from "three";
import { compileMaterial } from "../../../src/features/editor/lib/materials/compileMaterial.ts";
import { acquireField, connectedPatinaAt, generateConnectedPatinaField } from "../../../src/features/editor/lib/materials/fieldTexture.ts";
import { isParameterActive, materialRecipeSchema } from "../../../src/features/editor/lib/materials/recipe.ts";
import { WINC_FINISHES, wincFinishAssignment } from "../../../src/features/editor/pages/wincRecipes.ts";

const copper = wincFinishAssignment(WINC_FINISHES.find(finish => finish.id === "WINC-ANTIQUE-COPPER")).recipe;

test("connected narrow-band field is deterministic and periodic in both axes", () => {
  const seed = 20261212;
  const first = generateConnectedPatinaField(seed);
  assert.deepEqual(first, generateConnectedPatinaField(seed));
  assert.notDeepEqual(first, generateConnectedPatinaField(seed + 1));
  assert.ok(new Set(first).size > 80, "the quantized field should retain useful tonal variation");
  for (const [x, y] of [[-0.01, 24.6], [9.31, 0], [61.125, 97.5]]) {
    assert.ok(Math.abs(connectedPatinaAt(x, y, seed) - connectedPatinaAt(x + 128, y, seed)) < 1e-12);
    assert.ok(Math.abs(connectedPatinaAt(x, y, seed) - connectedPatinaAt(x, y + 128, seed)) < 1e-12);
  }
  assert.throws(() => connectedPatinaAt(Number.NaN, 0, seed), /coordinates must be finite/i);
});

test("connected field uses a repeat-filtered linear data texture and preserves requested coverage", () => {
  const seed = 481;
  const field = acquireField(seed, false, true);
  const texture = field.connectedTexture;
  assert.notEqual(texture, field.texture, "the experimental field has its own R8 map");
  assert.equal(texture.colorSpace, NoColorSpace);
  assert.equal(texture.wrapS, RepeatWrapping);
  assert.equal(texture.wrapT, RepeatWrapping);
  assert.equal(texture.minFilter, LinearMipmapLinearFilter);
  assert.equal(texture.generateMipmaps, true);
  const pixels = generateConnectedPatinaField(seed);
  const threshold = field.patinaThreshold(0.35, 0, 0, "connected");
  let covered = 0;
  for (const value of pixels) if (value / 255 >= threshold) covered += 1;
  assert.ok(Math.abs(covered / pixels.length - 0.35) < 0.02, "the sampled threshold should track the requested coverage");
  const scaledThreshold = field.patinaThreshold(0.35, 0, 0, "connected", 0.5);
  const sample = (x, y) => {
    const px = ((x % 128) + 128) % 128, py = ((y % 128) + 128) % 128;
    const x0 = Math.floor(px), y0 = Math.floor(py), fx = px - x0, fy = py - y0;
    const at = (sx, sy) => pixels[(sy * 128 + sx) % pixels.length] / 255;
    const top = at(x0, y0) * (1 - fx) + at((x0 + 1) % 128, y0) * fx;
    const bottom = at(x0, (y0 + 1) % 128) * (1 - fx) + at((x0 + 1) % 128, (y0 + 1) % 128) * fx;
    return top * (1 - fy) + bottom * fy;
  };
  let scaledCoverage = 0;
  for (let y = 0; y < 128; y += 1) for (let x = 0; x < 128; x += 1) {
    if (sample(x * 0.5, y * 0.5) >= scaledThreshold) scaledCoverage++;
  }
  assert.ok(Math.abs(scaledCoverage / pixels.length - 0.35) < 0.02, "a changed field scale should retain requested coverage");
  assert.equal(field.patinaThreshold(0, 0, 0, "connected"), 1);
  field.release();
  const withoutConnected = acquireField(seed + 1);
  assert.throws(() => withoutConnected.patinaThreshold(0.35, 0, 0, "connected"), /not acquired/i);
  withoutConnected.release();
});

test("shared compiler binds connected patina on planar and product-local volume surfaces", async () => {
  const surface = { halfSizeMm: new Vector2(15, 15), centreMm: new Vector2() };
  const input = materialRecipeSchema.parse({
    ...copper,
    patinaMode: "softCoverage",
    patinaMask: "uniform",
    patinaFieldModel: "connected",
    patinaMorphology: 0,
    patinaDetail: 0,
  });
  assert.equal(isParameterActive("patinaMorphologyScale", input), true, "the frequency control is bound directly to the connected shader field");
  assert.equal(isParameterActive("patinaDetail", input), false, "unused organic detail is hidden for the connected field");
  assert.equal(isParameterActive("patinaMorphology", input), false, "unused organic morphology blending is hidden for the connected field");
  const fragmentShader = ["common", "color_fragment", "roughnessmap_fragment", "metalnessmap_fragment", "normal_fragment_begin", "normal_fragment_maps", "lights_physical_fragment", "lights_fragment_begin", "lights_fragment_maps"]
    .map(chunk => `#include <${chunk}>`).join("\n");
  const makeShader = () => ({ uniforms: {}, vertexShader: "#include <common>\n#include <begin_vertex>", fragmentShader });
  const planar = compileMaterial(input, surface, "radial");
  const planarShader = makeShader();
  planar.onBeforeCompile(planarShader);
  assert.equal(planarShader.uniforms.g1PatinaFieldModel.value, 3);
  assert.notEqual(planarShader.uniforms.g1ConnectedField.value, planarShader.uniforms.g1Field.value);
  assert.match(planarShader.fragmentShader, /texture2D\(g1ConnectedField, g1MorphologyUv\)\.r/);

  const volume = compileMaterial(input, surface, "volume");
  const volumeShader = makeShader();
  volume.onBeforeCompile(volumeShader);
  assert.equal(volumeShader.uniforms.r5PatinaFieldModel.value, 3);
  assert.notEqual(volumeShader.uniforms.g1ConnectedField.value, volumeShader.uniforms.g1Field.value);
  assert.match(volumeShader.fragmentShader, /r5FieldConnected\(r5MorphologyP, vR5Normal\)/);

  let disposed = 0;
  planarShader.uniforms.g1ConnectedField.value.addEventListener("dispose", () => disposed++);
  planar.dispose();
  volume.dispose();
  await Promise.resolve();
  assert.equal(disposed, 1, "the connected map is disposed when the final shared-material lease ends");
});
