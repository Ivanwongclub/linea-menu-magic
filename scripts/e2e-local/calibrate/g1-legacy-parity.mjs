/** Compare the normal editor in the working tree and verified pre-G1 commit, without database writes. */
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import sharp from "sharp";
import { openEditor } from "../lib/calibration.mjs";

const baseline = process.env.G1_BASELINE_URL;
assert.ok(baseline, "Set G1_BASELINE_URL to the pre-G1 Vite server");
const current = process.env.G1_BASE_URL ?? "http://127.0.0.1:4185";
const model = fileURLToPath(new URL("../../../public/models/button-4hole.obj", import.meta.url));
const finish = {
  id: "fixture-copper", cyc_code: "CYC-0031", name: "Antique copper",
  base_color_hex: "#AA8C87", oxide_color_hex: "#2A2423", hex_approx: "#23130F",
  metalness: 1, roughness: 0.35, anisotropy: 0.8, clearcoat: 0, clearcoat_roughness: 0,
  two_tone: true, is_public: true, status: "active", surface: { code: "CIRCLE_BRUSHED", name: "Circle brushed" },
};
const product = {
  id: "fixture-button", name: "Legacy parity button", slug: "legacy-parity", item_code: "G1-PARITY",
  model_storage_path: "g1-parity.obj", default_finish_id: finish.id, material: { is_metal: true },
  model_scale_status: "confirmed", model_scale_factor: 1, model_scale_reference_variant_id: "fixture-size",
  product_size_variants: [{ id: "fixture-size", size_primary_mm: 10.8, size_label: "10.8 mm", is_default: true }],
  product_colours: [],
};

const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
try {
  async function render(base) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    const errors = [];
    const failedRequests = [];
    page.on("requestfailed", (request) => {
      const { pathname } = new URL(request.url());
      if (pathname.startsWith("/rest/") || pathname.startsWith("/storage/")) failedRequests.push(pathname);
    });
    page.on("pageerror", (error) => errors.push(error.stack ?? error.message));
    page.on("console", (message) => {
      if (/THREE\.WebGLProgram|shader error|WebGL: INVALID/i.test(message.text())) errors.push(message.text());
    });
    await page.route("**/*", (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
      const reply = (json) => route.fulfill({ json, headers });
      if (url.pathname.startsWith("/rest/v1/")) {
        if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
        assert.equal(request.method(), "GET", "Legacy parity must be read-only");
        if (url.pathname.endsWith("/products")) return reply([product]);
        if (url.pathname.endsWith("/product_finishes")) return reply([{ finishes: finish, sort_order: 0 }]);
        if (url.pathname.endsWith("/finishes")) return reply([finish]);
        return reply([]);
      }
      if (url.pathname === "/storage/v1/object/public/product-models/g1-parity.obj") {
        return route.fulfill({ path: model, headers, contentType: "text/plain" });
      }
      return url.origin === new URL(base).origin ? route.continue() : route.abort();
    });
    // Pin the normal editor at its own home frame before its first animation
    // tick. OrbitControls otherwise retains timing-dependent damping after reset.
    await page.route(/\/src\/features\/editor\/components\/EditorViewport\.tsx(?:\?|$)/, async (route) => {
      const response = await route.fetch();
      const source = await response.text();
      const idleOrbit = "const [autoRotate, setAutoRotate] = useState(true)";
      assert.ok(source.includes(idleOrbit), "Cannot pin the editor's default orbit");
      await route.fulfill({ response, body: source.replace(idleOrbit, idleOrbit.replace("true", "false")) });
    });
    const url = new URL("/designer-studio/editor/new?product=legacy-parity&calibration=1", base);
    await page.goto(base, { waitUntil: "domcontentloaded" });
    const consent = page.getByRole("button", { name: "Reject All" });
    if (await consent.isVisible()) await consent.click();
    const canvas = await openEditor(page, url.href).catch(async (error) => {
      const body = (await page.locator("body").innerText()).trim().slice(0, 500);
      throw new Error(`Legacy editor did not open at ${base}. ${errors.join(" ")} ${failedRequests.join(" ")} ${body}`, { cause: error });
    });
    const viewport = page.locator('[data-testid="editor-viewport"][data-occlusion="ready"][data-model-size-mm]');
    try {
      await viewport.waitFor({ timeout: 15000 });
    } catch (error) {
      const status = await page.getByTestId("editor-viewport").getAttribute("data-occlusion", { timeout: 500 }).catch(() => "viewport missing");
      throw new Error(`Legacy viewport did not settle (${status}) at ${base}. ${errors.join(" ")} ${failedRequests.join(" ")}`, { cause: error });
    }
    const camera = await canvas.getAttribute("data-camera-direction");
    assert.equal(camera, await canvas.getAttribute("data-camera-home"));
    const screenshot = await canvas.screenshot();
    const size = await viewport.getAttribute("data-model-size-mm");
    const meshes = await viewport.getAttribute("data-model-mesh-count");
    const projection = await canvas.getAttribute("data-view-projection");
    assert.deepEqual(errors, []);
    await context.close();
    return { screenshot, size, meshes, projection };
  }

  const before = await render(baseline);
  const after = await render(current);
  assert.ok(before.screenshot.length > 10000, "Baseline render must show the model");
  assert.equal(after.size, before.size);
  assert.equal(after.meshes, before.meshes);
  assert.equal(after.projection, before.projection);
  const [oldPixels, newPixels] = await Promise.all([before.screenshot, after.screenshot].map((png) => sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true })));
  assert.deepEqual(newPixels.info, oldPixels.info);
  let sum = 0;
  for (let i = 0; i < oldPixels.data.length; i++) sum += Math.abs(oldPixels.data[i] - newPixels.data[i]);
  const mean = sum / oldPixels.data.length;
  assert.ok(mean <= 0.01, `Normal editor legacy render differs from pre-G1 (mean channel difference: ${mean})`);
  console.log(`Legacy editor parity. Mean channel difference ${mean} on 0–255 scale (${after.size} mm, ${after.meshes} meshes)`);
} finally {
  await browser.close();
}
