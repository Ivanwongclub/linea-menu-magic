import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";

const base = process.env.G1_BASE_URL ?? "http://127.0.0.1:4185";
const evidence = process.env.G1_EVIDENCE_DIR ?? "/Users/a1234/.codex/visualizations/2026/12/06/wincyc-conditional-gradient-review";
const slug = "conditional-gradient-fixture";
const finish = { id: "fixture-nickel", cyc_code: "CYC-0004", name: "Fixture Brushed Nickel", base_color_hex: "#AAB0B8", metalness: 1, roughness: 0.4, anisotropy: 0.6, is_public: true, status: "active", surface: { code: "BRUSHED", name: "Brushed" } };
const product = { id: "conditional-gradient-product", slug, name: "Conditional Gradient Fixture", item_code: "E2E-COND-GRAD", model_storage_path: "conditional-gradient.obj", model_scale_status: "confirmed", model_scale_factor: 1, material: { is_metal: true }, default_finish_id: finish.id, model_branding_groups: [], model_branding_reference: null, product_size_variants: [{ id: "fixture-size", size_primary_mm: 30, is_default: true, sort_order: 0 }], product_colours: [] };

function boxObj() {
  const lines = [];
  for (let part = 0; part < 4; part++) {
    const x = -19 + part * 10;
    const base = part * 8 + 1;
    lines.push(...[[x,-4,-2],[x+8,-4,-2],[x+8,4,-2],[x,4,-2],[x,-4,2],[x+8,-4,2],[x+8,4,2],[x,4,2]].map(v => `v ${v.join(" ")}`));
    lines.push(`o Part${part}`, `g Part${part}`);
    for (const face of [[4,3,2,1],[5,6,7,8],[1,2,6,5],[2,3,7,6],[3,4,8,7],[4,1,5,8]]) lines.push(`f ${face.map(i => i + base - 1).join(" ")}`);
  }
  return `${lines.join("\n")}\n`;
}

await mkdir(evidence, { recursive: true });
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
  await page.route("**/*", route => {
    const request = route.request();
    const url = new URL(request.url());
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "GET,HEAD,OPTIONS" };
    if (url.pathname.startsWith("/rest/v1/")) {
      if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      assert.equal(request.method(), "GET", `fixture must remain read-only: ${url.pathname}`);
      return route.fulfill({ json: url.pathname.endsWith("/products") ? [product] : url.pathname.endsWith("/finishes") ? [finish] : [], headers });
    }
    if (url.pathname === "/storage/v1/object/public/product-models/conditional-gradient.obj") return route.fulfill({ body: boxObj(), headers, contentType: "text/plain" });
    if (url.origin === new URL(base).origin || ["fonts.googleapis.com", "fonts.gstatic.com"].includes(url.hostname)) return route.continue();
    return route.abort();
  });

  await page.goto(`${base}/designer-studio/editor/new?product=${slug}&freezeCamera=1`, { waitUntil: "domcontentloaded" });
  const consent = page.getByRole("button", { name: "Reject All" });
  if (await consent.isVisible().catch(() => false)) await consent.click();
  await page.getByTestId("editor-viewport").locator("canvas").first().waitFor({ timeout: 30000 });
  await page.waitForFunction(() => JSON.parse(document.querySelector('[data-testid="editor-viewport"]')?.getAttribute("data-parts") || "[]").length === 4, null, { timeout: 30000 });

  const rows = page.getByTestId("zone-row");
  for (let index = 0; index < 4; index++) {
    await page.getByTestId("add-zone").click();
    await page.getByTestId("add-zone-groups").click();
    await page.getByTestId("zone-draft-name").fill(`Zone ${index}`);
    await page.locator(`[data-testid="zone-region-part"][data-index="${index}"]`).click();
    await page.getByTestId("zone-draft-confirm").click();
    await rows.nth(index).click();
    const properties = page.getByTestId("zone-properties");
    await properties.getByTestId("appearance-custom-open").click();
    await page.getByTestId("custom-hex").fill(["#C94C37", "#357A83", "#AA7130", "#8270A6"][index]);
    await page.getByTestId("custom-apply").click();
  }

  const scoped = async index => {
    await rows.nth(index).click();
    return page.getByTestId("zone-properties").getByTestId("scoped-material-overrides");
  };
  const conductor = await scoped(0);
  await conductor.getByTestId("scoped-metalness-input").fill("100");
  await conductor.getByTestId("scoped-metalness-input").press("Tab");
  for (const index of [1, 3]) {
    const coated = await scoped(index);
    await coated.getByTestId("scoped-clearcoat-input").fill("50");
    await coated.getByTestId("scoped-clearcoat-input").press("Tab");
  }

  const partsToggle = page.getByTestId("parts-toggle");
  if (await partsToggle.getAttribute("aria-expanded") !== "true") await partsToggle.click();
  const parts = page.getByTestId("part-row");
  await parts.nth(0).getByTestId("part-select").click();
  for (let index = 1; index < 4; index++) await parts.nth(index).getByTestId("part-select").click({ modifiers: ["Meta"] });
  const gradient = page.getByTestId("bulk-scoped-material-gradient");
  await gradient.getByTestId("bulk-scoped-include-ior").check();
  await gradient.getByTestId("bulk-scoped-include-clearcoat-roughness").check();
  await gradient.getByTestId("bulk-preview-scoped-gradient").click();
  const review = gradient.getByTestId("bulk-scoped-gradient-review");
  assert.equal(await review.getAttribute("data-eligible"), "4");
  assert.match(await review.getByTestId("bulk-scoped-gradient-target-part-0").innerText(), /IOR skipped \(conductor\)/i);
  assert.match(await review.getByTestId("bulk-scoped-gradient-target-part-2").innerText(), /Coat roughness skipped \(no active clearcoat\)/i);
  assert.match(await review.getByTestId("bulk-scoped-gradient-target-part-1").innerText(), /Dielectric IOR/);
  assert.match(await review.getByTestId("bulk-scoped-gradient-target-part-1").innerText(), /Clearcoat roughness/);
  await page.screenshot({ path: `${evidence}/conditional-parameters-1440x1000.png`, animations: "disabled" });
  assert.deepEqual(errors, [], `browser errors: ${errors.join(" | ")}`);
  console.log(JSON.stringify({ eligible: 4, iorSkippedForConductor: true, coatRoughnessSkippedWithoutClearcoat: true, browserErrors: errors.length, evidence }, null, 2));
} finally {
  await browser.close();
}
