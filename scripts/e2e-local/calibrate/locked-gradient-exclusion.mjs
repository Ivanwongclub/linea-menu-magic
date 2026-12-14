import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "playwright";

const base = process.env.G1_BASE_URL ?? "http://127.0.0.1:4185";
const evidence = process.env.G1_EVIDENCE_DIR ?? "/Users/a1234/.codex/visualizations/2026/12/06/wincyc-locked-gradient-target-repeat";
const slug = "locked-gradient-fixture";
const finish = {
  id: "fixture-finish", cyc_code: "CYC-0001", name: "Fixture Nickel", base_color_hex: "#AAB0B8",
  metalness: 1, roughness: 0.4, is_public: true, status: "active", surface: { code: "POLISHED", name: "Polished" },
};
const product = {
  id: "fixture-product", slug, name: "Locked Gradient Fixture", item_code: "E2E-LOCKED",
  model_storage_path: "locked-gradient.obj", model_scale_status: "confirmed", model_scale_factor: 1,
  material: { is_metal: true }, default_finish_id: finish.id, model_branding_groups: [], model_branding_reference: null,
  product_size_variants: [{ id: "fixture-size", size_primary_mm: 30, is_default: true, sort_order: 0 }], product_colours: [],
};

function boxObj() {
  const vertices = [];
  const faces = [];
  for (let part = 0; part < 4; part++) {
    const x = -19 + part * 10;
    const start = vertices.length + 1;
    vertices.push(...[[x,-4,-2],[x+8,-4,-2],[x+8,4,-2],[x,4,-2],[x,-4,2],[x+8,-4,2],[x+8,4,2],[x,4,2]].map(v => `v ${v.join(" ")}`));
    faces.push(`o Part${part}`, `g Part${part}`);
    for (const face of [[4,3,2,1],[5,6,7,8],[1,2,6,5],[2,3,7,6],[3,4,8,7],[4,1,5,8]]) faces.push(`f ${face.map(i => i + start - 1).join(" ")}`);
  }
  return vertices.concat(faces).join("\n") + "\n";
}

await mkdir(evidence, { recursive: true });
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => { if (message.type() === "error") errors.push(`${message.text()} ${JSON.stringify(message.location())}`); });
  await page.route("**/*", route => {
    const request = route.request();
    const url = new URL(request.url());
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "GET,HEAD,OPTIONS" };
    const reply = json => route.fulfill({ json, headers });
    if (url.pathname.startsWith("/rest/v1/")) {
      if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      assert.equal(request.method(), "GET", `mocked Editor fixture must stay read-only: ${url.pathname}`);
      if (url.pathname.endsWith("/products")) return reply([product]);
      if (url.pathname.endsWith("/finishes")) return reply([finish]);
      return reply([]);
    }
    if (url.pathname === "/storage/v1/object/public/product-models/locked-gradient.obj") return route.fulfill({ body: boxObj(), headers, contentType: "text/plain" });
    if (url.origin === new URL(base).origin || ["fonts.googleapis.com", "fonts.gstatic.com"].includes(url.hostname)) return route.continue();
    return route.abort();
  });

  await page.goto(`${base}/designer-studio/editor/new?product=${slug}&freezeCamera=1`, { waitUntil: "domcontentloaded" });
  const consent = page.getByRole("button", { name: "Reject All" });
  if (await consent.isVisible().catch(() => false)) await consent.click();
  const viewport = page.getByTestId("editor-viewport");
  await viewport.locator("canvas").first().waitFor({ timeout: 30000 });
  await page.waitForFunction(() => JSON.parse(document.querySelector('[data-testid="editor-viewport"]')?.getAttribute("data-parts") || "[]").length === 4, null, { timeout: 30000 });

  const rows = page.getByTestId("zone-row");
  for (let index = 0; index < 4; index++) {
    await page.getByTestId("add-zone").click();
    await page.getByTestId("add-zone-groups").click();
    await page.getByTestId("zone-draft-name").fill(`Zone ${String.fromCharCode(65 + index)}`);
    await page.locator(`[data-testid="zone-region-part"][data-index="${index}"]`).click();
    await page.getByTestId("zone-draft-confirm").click();
    await rows.nth(index).click();
    const properties = page.getByTestId("properties-panel").getByTestId("zone-properties");
    await properties.getByTestId("appearance-custom-open").click();
    await page.getByTestId("custom-hex").fill(["#C94C37", "#357A83", "#AA7130", "#8270A6"][index]);
    await page.getByTestId("custom-apply").click();
  }

  const draft = async () => page.evaluate(name => JSON.parse(sessionStorage.getItem(`designer-studio:anon-draft:${name}`)).recipe, slug);
  await page.waitForTimeout(300);
  const zoneCRow = rows.nth(2);
  const zoneCId = await zoneCRow.getAttribute("data-zone-id");
  const zoneDId = await rows.nth(3).getAttribute("data-zone-id");
  const partsToggle = page.getByTestId("parts-toggle");
  if (await partsToggle.getAttribute("aria-expanded") !== "true") await partsToggle.click();
  const hiddenPart = page.locator('[data-testid="part-row"][data-index="3"]');
  await hiddenPart.getByTestId("part-visibility").click();
  assert.equal(await hiddenPart.getByTestId("part-visibility").getAttribute("aria-pressed"), "false");
  const partRows = page.getByTestId("part-row");
  await partRows.nth(2).getByTestId("part-select").click();
  const lock = page.getByTestId("selection-appearance-panel").getByTestId("model-colour-lock");
  await lock.click();
  await page.waitForFunction(() => document.querySelector('[data-testid="selection-appearance-panel"] [data-testid="model-colour-control"]')?.getAttribute("data-locked") === "1");
  await page.waitForTimeout(300);
  const before = await draft();
  const zoneCBefore = before.zones.find(zone => zone.id === zoneCId);
  const zoneDBefore = before.zones.find(zone => zone.id === zoneDId);

  await partRows.nth(0).getByTestId("part-select").click();
  await partRows.nth(1).getByTestId("part-select").click({ modifiers: ["Meta"] });
  await partRows.nth(2).getByTestId("part-select").click({ modifiers: ["Meta"] });
  await partRows.nth(3).getByTestId("part-select").click({ modifiers: ["Meta"] });
  const gradient = page.getByTestId("bulk-scoped-material-gradient");
  await gradient.getByTestId("bulk-scoped-include-roughness").check();
  await gradient.getByTestId("bulk-scoped-roughness-from-value").fill("20");
  await gradient.getByTestId("bulk-scoped-roughness-to-value").fill("80");
  await gradient.getByTestId("bulk-preview-scoped-gradient").click();
  const review = gradient.getByTestId("bulk-scoped-gradient-review");
  assert.equal(await review.getAttribute("data-eligible"), "2");
  assert.equal(await review.getAttribute("data-excluded"), "2");
  assert.match(await review.innerText(), /Part2\s+—\s+target is locked/i);
  assert.match(await review.innerText(), /Part3\s+—\s+part is hidden/i);
  await page.screenshot({ path: `${evidence}/review-1440x1000.png`, animations: "disabled" });

  await gradient.getByTestId("bulk-cancel-scoped-gradient").click();
  await page.waitForTimeout(250);
  const afterCancel = await draft();
  assert.deepEqual(afterCancel, before, "cancelling the review leaves the complete anonymous recipe unchanged");

  await gradient.getByTestId("bulk-preview-scoped-gradient").click();
  await gradient.getByTestId("bulk-apply-scoped-gradient").click();
  await gradient.getByTestId("bulk-scoped-gradient-applied").waitFor();
  await page.waitForTimeout(250);
  const afterApply = await draft();
  const zones = Object.fromEntries(afterApply.zones.map(zone => [zone.id, zone]));
  assert.equal(zones[await rows.nth(0).getAttribute("data-zone-id")].appearance.roughness_override, 0.2);
  assert.equal(zones[await rows.nth(1).getAttribute("data-zone-id")].appearance.roughness_override, 0.8);
  assert.deepEqual(zones[zoneCId], zoneCBefore, "the locked zone assignment remains byte-for-byte unchanged after apply");
  assert.deepEqual(zones[zoneDId], zoneDBefore, "the hidden part's zone assignment remains byte-for-byte unchanged after apply");
  assert.ok(afterApply.colour_locks?.includes("part:2"), "the part lock remains in the saved anonymous recipe");
  assert.ok(afterApply.hidden_groups?.includes(3), "the hidden part remains hidden in the saved anonymous recipe");
  await page.screenshot({ path: `${evidence}/applied-1440x1000.png`, animations: "disabled" });
  assert.deepEqual(errors, [], `browser errors: ${errors.join(" | ")}`);
  console.log(JSON.stringify({ eligible: 2, excluded: 2, exclusionReasons: ["target is locked", "part is hidden"], cancelPreservedRecipe: true, applyPreservedLockedAndHiddenZones: true, eligibleRoughness: [0.2, 0.8], lockedZoneId: zoneCId, hiddenZoneId: zoneDId, browserErrors: errors.length, evidence }, null, 2));
} finally {
  await browser.close();
}
