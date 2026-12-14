// GPU fixture: overlapping translucent zones on nested curved geometry.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import sharp from "sharp";
import { openEditorFor, stageAppearance } from "../lib/appearance.mjs";

const OUT = process.env.ZONE_OPACITY_OUT || "/tmp/wincyc-zone-opacity-overlap";

function sphereObj() {
  const lines = ["mtllib nested.mtl"];
  let vertexOffset = 0;
  let normalOffset = 0;
  const add = (name, material, radius, centreZ, rings = 20, segments = 40) => {
    lines.push(`o ${name}`, `usemtl ${material}`);
    const firstVertex = vertexOffset + 1;
    const firstNormal = normalOffset + 1;
    for (let lat = 0; lat <= rings; lat++) {
      const phi = Math.PI * lat / rings;
      for (let lon = 0; lon <= segments; lon++) {
        const theta = 2 * Math.PI * lon / segments;
        const x = radius * Math.sin(phi) * Math.cos(theta);
        const y = radius * Math.cos(phi);
        const z = centreZ + radius * Math.sin(phi) * Math.sin(theta);
        const nx = x / radius, ny = y / radius, nz = (z - centreZ) / radius;
        lines.push(`v ${x.toFixed(6)} ${y.toFixed(6)} ${z.toFixed(6)}`);
        lines.push(`vn ${nx.toFixed(6)} ${ny.toFixed(6)} ${nz.toFixed(6)}`);
      }
    }
    const index = (lat, lon) => firstVertex + lat * (segments + 1) + lon;
    const normal = (lat, lon) => firstNormal + lat * (segments + 1) + lon;
    const face = (a, b, c) => lines.push(`f ${a}//${normalFor(a)} ${b}//${normalFor(b)} ${c}//${normalFor(c)}`);
    const normalFor = vertex => firstNormal + vertex - firstVertex;
    for (let lat = 0; lat < rings; lat++) for (let lon = 0; lon < segments; lon++) {
      const a = index(lat, lon), b = index(lat, lon + 1), d = index(lat + 1, lon), c = index(lat + 1, lon + 1);
      if (lat > 0) face(a, b, d);
      if (lat < rings - 1) face(b, c, d);
    }
    vertexOffset += (rings + 1) * (segments + 1);
    normalOffset += (rings + 1) * (segments + 1);
  };
  add("Outer shell", "Outer", 7, 0);
  // The inner shell is shifted away from the default +Z camera while remaining
  // fully enclosed; its blue surface reveals whether outer-zone alpha blends.
  add("Inner shell", "Inner", 3, -2);
  return lines.join("\n");
}

const MTL = `newmtl Outer
Kd 0.92 0.08 0.035
Ns 8
newmtl Inner
Kd 0.03 0.16 0.96
Ns 8
`;

async function delta(aPath, bPath) {
  const [am, bm] = await Promise.all([sharp(aPath).metadata(), sharp(bPath).metadata()]);
  const width = Math.min(am.width, bm.width), height = Math.min(am.height, bm.height);
  const rect = meta => ({ left: Math.floor((meta.width - width) / 2), top: Math.floor((meta.height - height) / 2), width, height });
  const [a, b] = await Promise.all([
    sharp(aPath).extract(rect(am)).removeAlpha().raw().toBuffer({ resolveWithObject: true }),
    sharp(bPath).extract(rect(bm)).removeAlpha().raw().toBuffer({ resolveWithObject: true }),
  ]);
  assert.deepEqual(a.info, b.info, "compare the shared centered canvas crop if panel layout changes its outer height");
  let changedPixels = 0, maxChannelDelta = 0;
  for (let i = 0; i < a.data.length; i += a.info.channels) {
    const d = Math.max(Math.abs(a.data[i] - b.data[i]), Math.abs(a.data[i + 1] - b.data[i + 1]), Math.abs(a.data[i + 2] - b.data[i + 2]));
    if (d > 2) changedPixels++;
    maxChannelDelta = Math.max(maxChannelDelta, d);
  }
  return { changedPixels, maxChannelDelta };
}

async function saveCanvas(page, name) {
  const canvas = page.getByTestId("editor-viewport").locator("canvas").first();
  await page.waitForTimeout(450);
  const file = `${OUT}/${name}.png`;
  await canvas.screenshot({ path: file });
  return file;
}

async function centreRgb(file) {
  const meta = await sharp(file).metadata();
  const { data, info } = await sharp(file).extract({ left: Math.floor(meta.width / 2) - 3, top: Math.floor(meta.height / 2) - 3, width: 7, height: 7 }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const rgb = [0, 0, 0];
  for (let i = 0; i < data.length; i += info.channels) for (let c = 0; c < 3; c++) rgb[c] += data[i + c] / 49;
  return rgb;
}

export default async function ({ page, admin, editor, base, h }) {
  await mkdir(OUT, { recursive: true });
  const { product, restore } = await stageAppearance(admin, "sample-metal-pendants-brand-badges", "zone-opacity-curved-overlap.obj", { model: "dome" });
  let designId;
  try {
    await admin.from("designs").delete().eq("product_id", product.id).eq("owner_id", editor.userId);
    await page.setViewportSize({ width: 1440, height: 1000 });
    await h.login(editor);
    designId = await openEditorFor(page, base, product);
    const viewport = page.getByTestId("editor-viewport");
    const canvas = viewport.locator("canvas").first();
    const inputFiles = page.getByTestId("view-open-model-input");
    await inputFiles.setInputFiles([
      { name: "nested-spheres.obj", mimeType: "text/plain", buffer: Buffer.from(sphereObj()) },
      { name: "nested.mtl", mimeType: "text/plain", buffer: Buffer.from(MTL) },
    ]);
    await page.waitForFunction(() => JSON.parse(document.querySelector('[data-testid="editor-viewport"]')?.getAttribute("data-parts") ?? "[]").length === 2, null, { timeout: 20000 });
    const parts = JSON.parse(await viewport.getAttribute("data-parts"));
    const outer = parts.find(part => /Outer shell/.test(part.name));
    assert.ok(outer, `outer curved mesh detected: ${JSON.stringify(parts.map(p => p.name))}`);

    // First zone: all faces on the outer sphere, made translucent while the
    // inner blue sphere is behind it. This is the self-occlusion reference.
    await page.getByTestId("add-zone").click();
    await page.getByTestId("add-zone-groups").click();
    await page.getByTestId("zone-draft-reset-colour").click();
    await page.locator(`[data-testid="zone-region-part"][data-index="${outer.index}"]`).click();
    await page.getByTestId("zone-draft-confirm").click();
    const selectedZone = () => page.getByTestId("zone-properties");
    await selectedZone().waitFor({ timeout: 10000 });
    let opacity = selectedZone().getByTestId("scoped-opacity-input");
    const shellOpaque = await saveCanvas(page, "outer-shell-opacity-100");
    await opacity.fill("20"); await opacity.press("Tab");
    const shellTranslucent = await saveCanvas(page, "outer-shell-opacity-20");
    const shellDelta = await delta(shellOpaque, shellTranslucent);
    assert.ok(shellDelta.changedPixels > 1000 && shellDelta.maxChannelDelta > 10, `curved shell opacity visibly changes: ${JSON.stringify(shellDelta)}`);
    const [opaqueCentre, translucentCentre] = await Promise.all([centreRgb(shellOpaque), centreRgb(shellTranslucent)]);
    assert.ok(translucentCentre[2] > opaqueCentre[2] + 40, `the inner blue self-occluded shell is visible through the translucent outer shell: ${JSON.stringify({ opaqueCentre, translucentCentre })}`);

    // A later spatial plane intersects the earlier group zone. Later zones
    // must win on the overlap, with an independent alpha value.
    await page.getByTestId("add-zone").click();
    await page.getByTestId("zone-region-axis-x").click();
    await page.getByTestId("zone-draft-reset-colour").click();
    await page.getByTestId("zone-draft-confirm").click();
    const secondZone = selectedZone();
    await secondZone.waitFor({ timeout: 10000 });
    await page.getByTestId("zone-axis-x").click();
    await page.getByTestId("zone-plane-input").fill("-1");
    await page.getByTestId("zone-plane-input").blur();
    const overlaps = JSON.parse(await viewport.getAttribute("data-zone-overlaps") ?? "[]");
    assert.ok(overlaps.length > 0, "the group and plane regions overlap on curved geometry");
    await secondZone.getByTestId("scoped-opacity-input").fill("60");
    await secondZone.getByTestId("scoped-opacity-input").press("Tab");
    const laterZoneTranslucent = await saveCanvas(page, "overlap-later-zone-opacity-60");
    const overlapDelta = await delta(shellTranslucent, laterZoneTranslucent);
    assert.ok(overlapDelta.changedPixels > 500, `later overlapping zone alpha is applied: ${JSON.stringify(overlapDelta)}`);
    await secondZone.getByTestId("scoped-opacity-input").fill("25");
    await secondZone.getByTestId("scoped-opacity-input").press("Tab");
    const overlapLower = await saveCanvas(page, "overlap-later-zone-opacity-25");
    const overlapOpacityDelta = await delta(laterZoneTranslucent, overlapLower);
    assert.ok(overlapOpacityDelta.changedPixels > 500 && overlapOpacityDelta.maxChannelDelta > 3, `overlap zone opacity remains renderer-bound: ${JSON.stringify(overlapOpacityDelta)}`);

    // Orbit the model and ensure the zone shader remains present and reactive.
    const directionBefore = await canvas.getAttribute("data-camera-direction");
    const box = await canvas.boundingBox();
    assert.ok(box);
    await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.75, box.y + box.height * 0.52, { steps: 12 });
    await page.mouse.up();
    await page.waitForFunction(before => document.querySelector('[data-testid="editor-viewport"] canvas')?.getAttribute("data-camera-direction") !== before, directionBefore, { timeout: 10000 });
    await page.waitForTimeout(700);
    const orbitCapture = `${OUT}/overlap-orbit.png`;
    await page.screenshot({ path: orbitCapture, fullPage: true });
    const rotatedCanvas = await saveCanvas(page, "overlap-orbit-canvas");
    const orbitReactiveDelta = await delta(overlapLower, rotatedCanvas);
    assert.ok(orbitReactiveDelta.changedPixels > 500, `orbit changes the curved-zone view: ${JSON.stringify(orbitReactiveDelta)}`);
    return { fixture: "two nested closed spheres with distinct MTL reflectance", partCount: parts.length, overlapPairs: overlaps.length, opaqueCentre, translucentCentre, shellDelta, overlapDelta, overlapOpacityDelta, orbitReactiveDelta, cameraDirectionChanged: true };
  } finally {
    await admin.from("designs").delete().eq("product_id", product.id).eq("owner_id", editor.userId);
    await restore();
  }
}
