// E02: selected part and zone roughness/metalness overrides reach the shared shader.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { sharp } from "../lib/calibration.mjs";
import { BUTTON_FINISH, openEditorFor, stageAppearance as stageMaterialProduct } from "../lib/appearance.mjs";

const OUT = process.env.MATERIAL_OVERRIDE_OUT || "/tmp/wincyc-part-zone-material-overrides";

async function pixelDelta(left, right) {
  const a = await sharp(left).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const b = await sharp(right).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  assert.deepEqual(a.info, b.info, "material comparison canvas dimensions match");
  let changedPixels = 0;
  let maxChannelDelta = 0;
  for (let i = 0; i < a.data.length; i += a.info.channels) {
    const delta = Math.max(Math.abs(a.data[i] - b.data[i]), Math.abs(a.data[i + 1] - b.data[i + 1]), Math.abs(a.data[i + 2] - b.data[i + 2]));
    if (delta > 2) changedPixels++;
    maxChannelDelta = Math.max(maxChannelDelta, delta);
  }
  return { changedPixels, maxChannelDelta };
}

async function settleCanvas(page, canvas) {
  await page.waitForTimeout(350);
  return canvas.screenshot();
}

function importedFixture() {
  const vertices = [];
  const faces = [];
  for (const [offset, x] of [[0, -8], [8, 3]]) {
    const points = [[x, -4, -2], [x + 8, -4, -2], [x + 8, 4, -2], [x, 4, -2], [x, -4, 2], [x + 8, -4, 2], [x + 8, 4, 2], [x, 4, 2]];
    vertices.push(...points.map(point => `v ${point.join(" ")}`));
    const start = offset + 1;
    faces.push(`o ${offset === 0 ? "Body" : "Cap"}`, `usemtl ${offset === 0 ? "Nickel" : "Brass"}`);
    for (const [a, b, c, d] of [[4, 3, 2, 1], [5, 6, 7, 8], [1, 2, 6, 5], [2, 3, 7, 6], [3, 4, 8, 7], [4, 1, 5, 8]]) faces.push(`f ${[a, b, c, d].map(index => index + start - 1).join(" ")}`);
  }
  return {
    obj: `mtllib overrides.mtl\n${vertices.join("\n")}\n${faces.join("\n")}\n`,
    mtl: "newmtl Nickel\nKd 0.65 0.67 0.69\nNs 80\nnewmtl Brass\nKd 0.72 0.5 0.22\nNs 30\n",
  };
}

export default async function ({ page, base, admin, editor, h }) {
  await mkdir(OUT, { recursive: true });
  const { product, finishes, restore } = await stageMaterialProduct(admin, "sample-metal-pendants-brand-badges", "e2e-part-zone-material-overrides.obj");
  try {
    await admin.from("designs").delete().eq("product_id", product.id).eq("owner_id", editor.userId);
    await h.login(editor);
    await page.setViewportSize({ width: 1440, height: 1000 });
    await openEditorFor(page, base, product, "freezeCamera=1");
    const viewport = page.getByTestId("editor-viewport");
    const canvas = viewport.locator("canvas").first();
    const fixture = importedFixture();
    await page.getByTestId("view-open-model-input").setInputFiles([
      { name: "overrides.obj", mimeType: "text/plain", buffer: Buffer.from(fixture.obj) },
      { name: "overrides.mtl", mimeType: "text/plain", buffer: Buffer.from(fixture.mtl) },
    ]);
    await page.waitForFunction(() => JSON.parse(document.querySelector('[data-testid="editor-viewport"]')?.getAttribute("data-parts") || "[]").length === 2, null, { timeout: 20000 });
    const partsToggle = page.getByTestId("parts-toggle");
    if (await partsToggle.getAttribute("aria-expanded") !== "true") await partsToggle.click();
    const partRow = page.locator('[data-testid="part-row"][data-index="0"]');
    await partRow.getByTestId("part-select").click();

    const partAppearance = page.getByTestId("part-appearance");
    await partAppearance.waitFor({ timeout: 15000 });
    await h.selectOption(partAppearance.getByTestId("appearance-mode"), "Plated finish");
    await partAppearance.getByTestId("appearance-choose").click();
    const finish = page.locator(`[data-testid="appearance-picker"] [data-testid="finish-swatch"][data-code="${BUTTON_FINISH}"]`);
    await finish.waitFor({ timeout: 15000 });
    await finish.click();
    const properties = page.getByTestId("properties-panel");
    const propertyAppearance = properties.getByTestId("appearance-control");
    assert.equal(await propertyAppearance.getAttribute("data-finish-id"), finishes[BUTTON_FINISH].id, "the selected factory finish is the scalar baseline");
    const overrides = properties.getByTestId("scoped-material-overrides");
    assert.equal(await overrides.count(), 1, "advanced controls appear once in Properties, not in the quick selection card");
    const roughnessInput = overrides.getByTestId("scoped-roughness-input");
    const metalnessInput = overrides.getByTestId("scoped-metalness-input");
    await roughnessInput.waitFor({ timeout: 15000 });
    assert.equal(await page.getByTestId("scoped-material-overrides").first().getAttribute("data-owner-id"), `part-${await partRow.getAttribute("data-index")}`);

    await roughnessInput.fill("5");
    await roughnessInput.press("Tab");
    const lowRoughness = await settleCanvas(page, canvas);
    await writeFile(`${OUT}/part-low-roughness.png`, lowRoughness);
    await roughnessInput.fill("95");
    await roughnessInput.press("Tab");
    const highRoughness = await settleCanvas(page, canvas);
    await writeFile(`${OUT}/part-high-roughness.png`, highRoughness);
    const roughnessDelta = await pixelDelta(lowRoughness, highRoughness);
    assert.ok(roughnessDelta.changedPixels > 100 && roughnessDelta.maxChannelDelta > 3, `part roughness should change actual pixels: ${JSON.stringify(roughnessDelta)}`);

    await metalnessInput.fill("5");
    await metalnessInput.press("Tab");
    const lowMetalness = await settleCanvas(page, canvas);
    await writeFile(`${OUT}/part-low-metalness.png`, lowMetalness);
    await metalnessInput.fill("95");
    await metalnessInput.press("Tab");
    const highMetalness = await settleCanvas(page, canvas);
    await writeFile(`${OUT}/part-high-metalness.png`, highMetalness);
    const metalnessDelta = await pixelDelta(lowMetalness, highMetalness);
    assert.ok(metalnessDelta.changedPixels > 100 && metalnessDelta.maxChannelDelta > 3, `part metalness should change actual pixels: ${JSON.stringify(metalnessDelta)}`);

    await page.keyboard.press(`${process.platform === "darwin" ? "Meta" : "Control"}+z`);
    await page.waitForFunction(() => document.querySelector('[data-testid="scoped-metalness-input"]')?.value === "5", null, { timeout: 10000 });
    await page.keyboard.press(`${process.platform === "darwin" ? "Meta" : "Control"}+Shift+z`);
    await page.waitForFunction(() => document.querySelector('[data-testid="scoped-metalness-input"]')?.value === "95", null, { timeout: 10000 });

    return { partIndex: await partRow.getAttribute("data-index"), roughnessDelta, metalnessDelta, undoRedo: true, localFilePreview: true };
  } finally {
    await admin.from("designs").delete().eq("product_id", product.id).eq("owner_id", editor.userId);
    await restore();
  }
}
