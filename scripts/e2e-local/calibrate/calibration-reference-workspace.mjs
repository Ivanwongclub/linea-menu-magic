import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const base = process.env.G1_BASE_URL ?? "http://127.0.0.1:4185";
const evidence = process.env.CALIBRATION_REFERENCE_EVIDENCE_DIR;
const comparisonEvidence = evidence ? path.join(evidence, "public-reference-comparisons") : null;
const imageUrl = process.env.CALIBRATION_REFERENCE_IMAGE_URL ?? "https://reference.example/nickel.png";
const sourceUrl = process.env.CALIBRATION_REFERENCE_SOURCE_URL ?? "https://reference.example/finish-page";
if (evidence) await mkdir(evidence, { recursive: true });
if (comparisonEvidence) await mkdir(comparisonEvidence, { recursive: true });
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEklEQVR4nGNsaGhgYGBgYgADABIqAYQKPxU1AAAAAElFTkSuQmCC", "base64");
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => { if (/shader error|WebGL: INVALID|THREE\.WebGLProgram/i.test(message.text())) errors.push(message.text()); });
  await page.addInitScript(() => localStorage.setItem("wincyc_cookie_consent", JSON.stringify({
    status: "rejected_all", consent: { necessary: true, analytics: false, marketing: false, functional: false }, savedAt: new Date().toISOString(),
  })));
  const bulkProductRows = Array.from({ length: 500 }, (_, index) => ({
    id: `calibration-bulk-fixture-${index}`, slug: `bulk-fixture-${index}`, name: `Bulk Fixture ${index}`,
    item_code: `BULK-${index}`, model_storage_path: `bulk-${index}.stl`, model_scale_status: "unconfirmed",
    model_scale_factor: null, model_scale_reference_variant_id: null, model_branding_groups: [], model_branding_reference: null,
    material: { is_metal: true }, default_finish_id: null, product_size_variants: [], product_colours: [],
  }));
  const productPreviewFixtures = [{
    id: "calibration-unconfirmed-scale-fixture", slug: "20mm-shank-button-stl", name: "20 mm Shank Button",
    item_code: "LOCAL-FIXTURE", model_storage_path: "fixture-shank.stl", model_scale_status: "unconfirmed",
    model_scale_factor: null, model_scale_reference_variant_id: null, model_branding_groups: [], model_branding_reference: null,
    material: { is_metal: true }, default_finish_id: null, product_size_variants: [], product_colours: [],
  }, {
    id: "calibration-confirmed-scale-fixture", slug: "confirmed-fixture", name: "Scale Confirmed Fixture",
    item_code: "LOCAL-READY", model_storage_path: "fixture-confirmed.obj", model_scale_status: "confirmed",
    model_scale_factor: 1, model_scale_reference_variant_id: null, model_branding_groups: [], model_branding_reference: null,
    material: { is_metal: true }, default_finish_id: null, product_size_variants: [], product_colours: [],
  }];
  const productPageRanges = [];
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.pathname.includes("/storage/v1/object/public/product-models/fixture-confirmed.obj")) {
      return route.fulfill({ status: 200, contentType: "model/obj", body: "o ScaleConfirmedFixture\nv 0 0 0\nv 20 0 0\nv 0 10 0\nf 1 2 3\n" });
    }
    if (url.pathname.endsWith("/rest/v1/products") && url.searchParams.get("model_storage_path") === "not.is.null") {
      const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "GET, OPTIONS", "access-control-expose-headers": "content-range", "content-type": "application/json" };
      if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      const rangeStart = Number(url.searchParams.get("offset") ?? route.request().headers().range?.match(/^(\d+)-/)?.[1] ?? 0);
      productPageRanges.push(rangeStart);
      const pageRows = rangeStart < bulkProductRows.length
        ? bulkProductRows.slice(rangeStart, rangeStart + 250)
        : productPreviewFixtures;
      headers["content-range"] = `${rangeStart}-${rangeStart + pageRows.length - 1}/502`;
      return route.fulfill({ status: 200, headers, json: pageRows });
    }
    if (url.origin === new URL(base).origin) return route.continue();
    if (url.origin === "https://reference.example") return route.fulfill({ status: 200, contentType: "image/png", body: png });
    if (route.request().resourceType() === "image" && url.protocol === "https:") return route.fulfill({ status: 200, contentType: "image/png", body: png });
    return route.abort();
  });
  await page.goto(new URL("/designer-studio/calibration/g1", base).href, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Material & Finish Lab" }).waitFor();
  await page.waitForFunction(() => document.querySelector('[data-testid="calibration-reference-pane"] a')?.getAttribute("href") === "https://www.atomicpvd.com.au/products/46-4-gold");
  await page.waitForFunction(() => { const view = document.querySelector('[data-testid="coupon-B"]'); const canvas = view?.querySelector("canvas"); return canvas && canvas.dataset.calibrationFrame === view.dataset.calibrationState; });
  const initialDiscCoverage = await page.locator('[data-testid="coupon-B"] canvas').evaluate(canvas => {
    const scratch = document.createElement("canvas"); scratch.width = canvas.width; scratch.height = canvas.height;
    const context = scratch.getContext("2d", { willReadFrequently: true }); context.drawImage(canvas, 0, 0);
    const { data, width, height } = context.getImageData(0, 0, canvas.width, canvas.height);
    let left = width, top = height, right = -1, bottom = -1;
    for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
      const index = (y * width + x) * 4;
      if (Math.abs(data[index] - 36) + Math.abs(data[index + 1] - 36) + Math.abs(data[index + 2] - 38) < 12) continue;
      left = Math.min(left, x); top = Math.min(top, y); right = Math.max(right, x); bottom = Math.max(bottom, y);
    }
    return { widthRatio: (right - left + 1) / width, heightRatio: (bottom - top + 1) / height };
  });
  assert.ok(initialDiscCoverage.heightRatio >= 0.55 && initialDiscCoverage.heightRatio <= 0.88, `default disc should make useful use of the viewport without touching its edges: ${JSON.stringify(initialDiscCoverage)}`);
  assert.equal(await page.getByTestId("calibration-finish").count(), 10);
  assert.equal(await page.getByTestId("simple-material-controls").count(), 1);
  const reflectanceTint = page.getByLabel("Reflectance tint", { exact: true });
  const expectBaseColour = expected => page.waitForFunction(expectedColour => {
    const view = document.querySelector('[data-testid="coupon-B"]');
    try { return JSON.parse(view?.dataset.calibrationState ?? "{}").recipe?.baseColour === expectedColour; }
    catch { return false; }
  }, expected);
  await reflectanceTint.fill("#C4C5C4");
  await expectBaseColour("#C4C5C4");
  assert.equal((await page.getByLabel("Reflectance tint swatch").inputValue()).toUpperCase(), "#C4C5C4", "HEX entry should update the visual swatch");
  await reflectanceTint.fill("196, 197, 196");
  await expectBaseColour("#C4C5C4");
  await reflectanceTint.fill("Pantone 185 C");
  await expectBaseColour("#E4002B");
  await reflectanceTint.fill("1234 C");
  await reflectanceTint.blur();
  await page.getByText(/not in the supported coated-colour subset/i).waitFor();
  await expectBaseColour("#E4002B");
  await page.locator('[data-testid="calibration-finish"][data-code="WINC-SHINY-LIGHT-GOLD"]').click();
  const simpleNumber = async (label, value) => {
    const input = page.locator(".fl-simple-controls .fl-number").filter({ hasText: label }).locator('input[type="number"]');
    await input.fill(String(value));
    await input.blur();
    await page.waitForFunction(({ key, expected }) => {
      const view = document.querySelector('[data-testid="coupon-B"]');
      try { return JSON.parse(view?.dataset.calibrationState ?? "{}").recipe?.[key] === expected; }
      catch { return false; }
    }, { key: label === "Surface gloss" ? "roughness" : "oxideCoverage", expected: value });
    return input;
  };
  const gloss = await simpleNumber("Surface gloss", 0.33);
  const oxidation = await simpleNumber("Oxidation amount", 0.2);
  await page.getByRole("button", { name: "Advanced" }).click();
  const activeRecipe = JSON.parse(await page.locator('[data-testid="coupon-B"]').getAttribute("data-calibration-state")).recipe;
  assert.equal((await page.getByLabel("Oxide colour", { exact: true }).inputValue()).toLowerCase(), activeRecipe.secondaryColour.toLowerCase(), "Advanced should reveal the current recipe's oxide colour");
  assert.equal(await page.getByLabel("Patina distribution").inputValue(), "uniform");
  const oxidationGroup = page.locator("details.fl-group").filter({ hasText: "Oxidation and ageing" });
  await oxidationGroup.locator("summary").click();
  const patinaSpread = oxidationGroup.getByLabel("Patina spread", { exact: true });
  await patinaSpread.fill("0.5");
  await patinaSpread.blur();
  await page.getByTestId("patina-cell-scale").filter({ hasText: "0.48 mm" }).waitFor();
  await page.locator("details.fl-group").filter({ hasText: "Surface brushing" }).locator("summary").click();
  await page.getByLabel("Groove depth, peak-to-valley (mm)", { exact: true }).waitFor();
  await page.locator("details.fl-group").filter({ hasText: "Microtexture" }).locator("summary").click();
  const sampleCanvas = page.locator('[data-testid="coupon-B"] canvas');
  const readPreviewPixels = () => sampleCanvas.evaluate(canvas => {
    const scratch = document.createElement("canvas"); scratch.width = canvas.width; scratch.height = canvas.height;
    const context = scratch.getContext("2d", { willReadFrequently: true }); context.drawImage(canvas, 0, 0);
    return Array.from(context.getImageData(0, 0, canvas.width, canvas.height).data);
  });
  const microRoughness = page.getByLabel("Micro-roughness variation", { exact: true });
  await microRoughness.fill("0");
  await microRoughness.blur();
  await page.waitForFunction(() => {
    try { return JSON.parse(document.querySelector('[data-testid="coupon-B"]')?.dataset.calibrationState ?? "{}").recipe?.microRoughness === 0; }
    catch { return false; }
  });
  const beforeMicroRoughness = await readPreviewPixels();
  await microRoughness.fill("0.4");
  await microRoughness.blur();
  await page.waitForFunction(() => {
    try { return JSON.parse(document.querySelector('[data-testid="coupon-B"]')?.dataset.calibrationState ?? "{}").recipe?.microRoughness === 0.4; }
    catch { return false; }
  });
  await page.waitForTimeout(100);
  const afterMicroRoughness = await readPreviewPixels();
  const microRoughnessChangedPixels = afterMicroRoughness.reduce((count, value, index) => count + (index % 4 !== 3 && Math.abs(value - beforeMicroRoughness[index]) > 2 ? 1 : 0), 0);
  assert.ok(microRoughnessChangedPixels > 0, "micro-roughness control should visibly alter the compiled GPU preview");
  await page.getByRole("button", { name: "Simple" }).click();
  assert.equal(await gloss.inputValue(), "0.33", "Simple/Advanced switching must preserve roughness");
  assert.equal(await oxidation.inputValue(), "0.2", "Simple/Advanced switching must preserve oxidation");

  await page.locator(".fl-setup > summary").click();
  await page.getByLabel("Lighting", { exact: true }).selectOption("balanced");
  assert.match(await page.locator(".fl-stage").innerText(), /stays identical across recipes; lighting and exposure are not per-finish corrections/);
  assert.equal(await page.getByLabel("Inspection light azimuth (°)").count(), 0, "Balanced environment has no added directional light controls");
  await page.getByLabel("Lighting", { exact: true }).selectOption("direction");
  const exposure = page.locator(".fl-number").filter({ hasText: "Exposure" }).locator('input[type="number"]');
  await exposure.fill("1.4");
  await exposure.blur();
  await page.getByTestId("reset-inspection-conditions").click();
  assert.equal(await page.getByLabel("Lighting", { exact: true }).inputValue(), "balanced");

  await page.locator('[data-testid="calibration-finish"][data-code="WINC-BRIGHT-NICKEL"]').click();
  await page.locator(".fl-setup > summary").click();
  await page.locator("summary").filter({ hasText: "Reference images" }).click();
  await page.locator("summary").filter({ hasText: "Recipe & preview details" }).click();
  const finishCodes = await page.getByTestId("calibration-finish").evaluateAll(items => items.map(item => item.dataset.code));
  const loadedCuratedReferences = [];
  for (const code of finishCodes) {
    await page.locator(`[data-testid="calibration-finish"][data-code="${code}"]`).click();
    if (code === "WINC-PEARL-NICKEL") {
      assert.match(await page.getByTestId("calibration-limitations").innerText(), /WINC recipe does not supply thin-film optical measurements, so the initial response is off/i);
      assert.equal(JSON.parse(await page.locator('[data-testid="coupon-B"]').getAttribute("data-calibration-state")).recipe.pearlAmount, 0);
    }
    await page.waitForFunction(() => {
      const image = document.querySelector('[data-testid="calibration-reference-pane"] img');
      return !!image && ((image.complete && image.naturalWidth > 1) || !!document.querySelector('[data-testid="calibration-reference-pane"] [role="alert"]'));
    }, null, { timeout: 20000 });
    const result = await page.locator('[data-testid="calibration-reference-pane"] img').evaluate(image => ({ width: image.naturalWidth, height: image.naturalHeight, loaded: image.complete && image.naturalWidth > 1 }));
    assert.equal(result.loaded, true, `Curated reference image did not load for ${code}`);
    loadedCuratedReferences.push({ code, ...result });
    if (comparisonEvidence) await page.screenshot({ path: path.join(comparisonEvidence, `${code}.png`), fullPage: true });
    if (code === "WINC-SHINY-LIGHT-GOLD") {
      const option = page.getByTestId("alternate-reference-option").filter({ hasText: "Zephra" });
      await option.getByRole("button", { name: "Load alternate image" }).click();
      await page.waitForFunction(() => {
        const image = document.querySelector('[data-testid="calibration-reference-pane"] img');
        return !!image && image.complete && image.naturalWidth > 1 && image.naturalHeight > 1;
      }, null, { timeout: 20000 });
      assert.equal(await page.getByRole("link", { name: "Open cited source page" }).getAttribute("href"), "https://zephra.com.au/products/brushed-gold-colour-sample");
      assert.match(await page.locator('[data-testid="calibration-reference-pane"]').innerText(), /PVD Brushed Gold 50×40 mm sample.*Zephra/i);
      assert.match(await page.locator(".fl-reference-disclaimer").innerText(), /Supplementary digital comparator.*not the selected target or a WINC physical sample/i);
      loadedCuratedReferences.push({ code: `${code}:ZephraAlternate`, width: 2, height: 2, loaded: true, imageResponse: "deterministic test stub" });
    } else if (code === "WINC-ANTIQUE-BRASS") {
      const option = page.getByTestId("alternate-reference-option").filter({ hasText: "Classic Brass" });
      await option.getByRole("button", { name: "Load alternate image" }).click();
      await page.waitForFunction(() => {
        const image = document.querySelector('[data-testid="calibration-reference-pane"] img');
        return !!image && image.complete && image.naturalWidth > 1 && image.naturalHeight > 1;
      }, null, { timeout: 20000 });
      assert.equal(await page.getByRole("link", { name: "Open cited source page" }).getAttribute("href"), "https://classicbrass.com/finishes/");
      assert.match(await page.locator('[data-testid="calibration-reference-pane"]').innerText(), /Antique Brass AB isolated round coupon.*Classic Brass/i);
      assert.match(await page.locator(".fl-reference-disclaimer").innerText(), /Supplementary digital comparator.*not the selected target or a WINC physical sample/i);
      if (comparisonEvidence) await page.screenshot({ path: path.join(comparisonEvidence, `WINC-ANTIQUE-BRASS-CLASSIC-BRASS-acceptance-reference-1440x900.png`), fullPage: true });
      loadedCuratedReferences.push({ code: `${code}:ClassicBrassAlternate`, width: 2, height: 2, loaded: true, imageResponse: "deterministic test stub" });
    } else if (code === "WINC-ROSE-GOLD") {
      const option = page.getByTestId("alternate-reference-option").filter({ hasText: "Radomonte" });
      await option.getByRole("button", { name: "Load alternate image" }).click();
      await page.waitForFunction(() => {
        const image = document.querySelector('[data-testid="calibration-reference-pane"] img');
        return !!image && image.complete && image.naturalWidth > 1 && image.naturalHeight > 1;
      }, null, { timeout: 20000 });
      assert.equal(await page.getByRole("link", { name: "Open cited source page" }).getAttribute("href"), "https://www.radomonte.it/en/brand/finishes-tapware-steel");
      assert.match(await page.locator('[data-testid="calibration-reference-pane"]').innerText(), /Roseè PVD radial-brushed disc.*Radomonte/i);
      assert.match(await page.locator(".fl-reference-disclaimer").innerText(), /Supplementary digital comparator.*not the selected target or a WINC physical sample/i);
      loadedCuratedReferences.push({ code: `${code}:RadomonteAlternate`, width: 2, height: 2, loaded: true, imageResponse: "deterministic test stub" });
    }
  }
  await page.locator('[data-testid="calibration-finish"][data-code="WINC-ANTIQUE-BRASS"]').click();
  await page.waitForFunction(() => document.querySelector('[data-testid="calibration-finish"][data-code="WINC-ANTIQUE-BRASS"]')?.classList.contains("fl-active"));
  await page.waitForFunction(() => document.querySelector('[data-testid="calibration-reference-pane"] a')?.getAttribute("href") === "https://classicbrass.com/finishes/");
  assert.equal(
    await page.getByRole("link", { name: "Open cited source page" }).getAttribute("href"),
    "https://classicbrass.com/finishes/",
    "switching back to Antique Brass should restore its chosen Classic Brass reference",
  );
  await page.locator('[data-testid="calibration-finish"][data-code="WINC-BRIGHT-NICKEL"]').click();
  await page.waitForFunction(() => document.querySelector('[data-testid="calibration-finish"][data-code="WINC-BRIGHT-NICKEL"]')?.classList.contains("fl-active"));
  await page.waitForFunction(() => document.querySelector('[data-testid="calibration-reference-pane"] a')?.getAttribute("href") === "https://www.fionamcdonald.com/metal-finishes");
  assert.equal(
    await page.getByRole("link", { name: "Open cited source page" }).getAttribute("href"),
    "https://www.fionamcdonald.com/metal-finishes",
    "switching to Bright Nickel should show its own primary reference",
  );
  await page.locator('[data-testid="calibration-finish"][data-code="WINC-ANTIQUE-BRASS"]').click();
  await page.waitForFunction(() => document.querySelector('[data-testid="calibration-finish"][data-code="WINC-ANTIQUE-BRASS"]')?.classList.contains("fl-active"));
  await page.waitForFunction(() => document.querySelector('[data-testid="calibration-reference-pane"] a')?.getAttribute("href") === "https://classicbrass.com/finishes/");
  assert.equal(
    await page.getByRole("link", { name: "Open cited source page" }).getAttribute("href"),
    "https://classicbrass.com/finishes/",
    "switching between finishes must preserve the selected reference per finish",
  );
  await page.locator('[data-testid="calibration-finish"][data-code="WINC-BRIGHT-NICKEL"]').click();
  await page.getByTestId("load-curated-reference").click();
  assert.equal(await page.getByLabel("Reference source page URL").inputValue(), "https://www.fionamcdonald.com/metal-finishes");
  await page.getByTestId("calibration-reference-pane").waitFor();
  await page.getByRole("img", { name: /third-party digital appearance reference/ }).waitFor();
  await page.waitForFunction(() => {
    const image = document.querySelector('[data-testid="calibration-reference-pane"] img');
    return image?.complete && image.naturalWidth > 1;
  });
  const referenceImageSize = await page.locator('[data-testid="calibration-reference-pane"] img').evaluate(image => ({ width: image.naturalWidth, height: image.naturalHeight, loaded: image.complete }));
  assert.match(await page.locator(".fl-reference-disclaimer").innerText(), /Owner-selected digital appearance target.*not a WINC physical sample/i);
  assert.equal(await page.getByRole("link", { name: "Open cited source page" }).getAttribute("href"), "https://www.fionamcdonald.com/metal-finishes");
  await page.getByTestId("save-reference-local").click();
  await page.waitForFunction(() => !!document.querySelector('[aria-label="Saved reference"]')?.value);
  const savedOnlineReferenceId = await page.getByLabel("Saved reference").inputValue();
  assert.ok(savedOnlineReferenceId, "online reference should save a device-local record");
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.locator("summary").filter({ hasText: "Reference images" }).click();
  await page.getByRole("heading", { name: "Material & Finish Lab" }).waitFor();
  await page.waitForFunction(id => Array.from(document.querySelectorAll('[aria-label="Saved reference"] option')).some(option => option.value === id), savedOnlineReferenceId);
  await page.getByLabel("Saved reference").selectOption(savedOnlineReferenceId);
  await page.waitForFunction(() => {
    const image = document.querySelector('[data-testid="calibration-reference-pane"] img');
    return image?.complete && image.naturalWidth > 1;
  });
  assert.equal(await page.getByRole("link", { name: "Open cited source page" }).getAttribute("href"), "https://www.fionamcdonald.com/metal-finishes", "online source attribution should survive reload");
  await page.getByTestId("remove-reference-local").click();
  await page.waitForFunction(() => document.querySelector('[aria-label="Saved reference"]')?.value === "");
  await page.locator('[data-testid="calibration-finish"][data-code="WINC-BRIGHT-NICKEL"]').click();
  await page.getByTestId("load-curated-reference").click();
  await page.locator(".fl-setup > summary").click();
  await page.getByLabel("Lighting", { exact: true }).selectOption("balanced");
  await page.waitForFunction(() => { const view = document.querySelector('[data-testid="coupon-B"]'); const canvas = view?.querySelector("canvas"); return canvas && canvas.dataset.calibrationFrame === view.dataset.calibrationState; });
  if (evidence) await page.screenshot({ path: path.join(evidence, "bright-nickel-balanced-neutral-1440x900.png"), fullPage: true });
  await page.getByTestId("reset-inspection-conditions").click();
  await page.getByLabel("Reference label").fill("Updated nickel guide");
  await page.getByLabel("Reference source page URL").fill("https://reference.example/updated-source");
  assert.match(await page.locator('[data-testid="calibration-reference-pane"]').innerText(), /Updated nickel guide/);
  assert.equal(await page.getByRole("link", { name: "Open cited source page" }).getAttribute("href"), "https://reference.example/updated-source");
  await page.getByLabel("Reference label").fill("Bright Nickel · public visual sample");
  await page.getByLabel("Reference source page URL").fill(sourceUrl);

  await page.getByRole("button", { name: "Save A baseline" }).click();
  assert.equal(await page.locator('[data-testid="coupon-A"] canvas').count(), 1);
  assert.equal(await page.locator('[data-testid="coupon-B"] canvas').count(), 1);
  await page.waitForFunction(() => ["A", "B"].every(side => {
    const view = document.querySelector(`[data-testid="coupon-${side}"]`);
    return view?.querySelector("canvas")?.dataset.calibrationFrame === view.dataset.calibrationState;
  }));
  if (evidence) await page.screenshot({ path: path.join(evidence, "material-lab-reference-desktop-1440x900.png"), fullPage: true });

  await page.getByLabel("Direct reference image URL").fill(imageUrl);
  await page.getByLabel("Reference source page URL").fill(sourceUrl);
  await page.getByRole("button", { name: "Compare online image" }).click();
  await page.waitForFunction(() => {
    const image = document.querySelector('[data-testid="calibration-reference-pane"] img');
    return image?.complete && image.naturalWidth > 1;
  });
  const manuallyEnteredReferenceLoaded = await page.locator('[data-testid="calibration-reference-pane"] img').evaluate(image => image.naturalWidth > 1);
  assert.equal(manuallyEnteredReferenceLoaded, true, "manually entered online reference should load a valid image");

  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(150);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert.equal(overflow, 0, `Mobile horizontal overflow is ${overflow}px`);
  if (evidence) await page.screenshot({ path: path.join(evidence, "material-lab-reference-mobile-390x844.png"), fullPage: true });
  await page.getByLabel("Upload reference image").setInputFiles({ name: "owner-sample.png", mimeType: "image/png", buffer: png });
  assert.match(await page.locator('[data-testid="calibration-reference-pane"]').innerText(), /owner-sample\.png/);
  assert.equal(await page.locator('[data-testid="calibration-reference-pane"] a').count(), 0, "A local upload must not inherit an unrelated web attribution");
  await page.locator('[data-testid="calibration-finish"][data-code="WINC-ANTIQUE-SILVER"]').click();
  await page.waitForFunction(() => document.querySelector('[data-testid="calibration-finish"][data-code="WINC-ANTIQUE-SILVER"]')?.classList.contains("fl-active"));
  await page.locator('[data-testid="calibration-finish"][data-code="WINC-BRIGHT-NICKEL"]').click();
  await page.waitForFunction(() => document.querySelector('[data-testid="calibration-finish"][data-code="WINC-BRIGHT-NICKEL"]')?.classList.contains("fl-active"));
  await page.getByText("owner-sample.png", { exact: false }).waitFor();
  assert.equal(await page.locator('[data-testid="calibration-reference-pane"] a').count(), 0, "switching finishes must restore a local upload without web attribution");
  await page.getByTestId("save-reference-local").click();
  await page.waitForFunction(() => !!document.querySelector('[aria-label="Saved reference"]')?.value);
  const savedLocalReferenceId = await page.getByLabel("Saved reference").inputValue();
  assert.ok(savedLocalReferenceId, "local upload should save a device-local record");
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.locator("summary").filter({ hasText: "Reference images" }).click();
  await page.getByRole("heading", { name: "Material & Finish Lab" }).waitFor();
  await page.waitForFunction(id => Array.from(document.querySelectorAll('[aria-label="Saved reference"] option')).some(option => option.value === id), savedLocalReferenceId);
  await page.getByLabel("Saved reference").selectOption(savedLocalReferenceId);
  await page.waitForFunction(() => {
    const image = document.querySelector('[data-testid="calibration-reference-pane"] img');
    return image?.complete && image.naturalWidth > 0;
  });
  assert.match(await page.locator('[data-testid="calibration-reference-pane"]').innerText(), /owner-sample\.png/, "local image and label should restore after reload");
  assert.equal(await page.locator('[data-testid="calibration-reference-pane"] a').count(), 0, "restored local images must still have no remote attribution");
  await page.getByTestId("remove-reference-local").click();
  await page.waitForFunction(() => document.querySelector('[aria-label="Saved reference"]')?.value === "");
  await page.getByRole("button", { name: "Remove reference image" }).click();
  assert.equal(await page.getByTestId("calibration-reference-pane").count(), 0);
  await page.getByLabel("Preview geometry", { exact: true }).selectOption("product");
  await page.getByText(/Only active public products with stored 3D models are listed/i).waitFor();
  await page.waitForFunction(() => Array.from(document.querySelectorAll('[aria-label="Product model"] option')).some(option => option.textContent?.includes("Bulk Fixture 249")));
  assert.equal(await page.locator('[aria-label="Product model"] option').count(), 251, "first page should contain its 250 unique products plus the placeholder");
  await page.getByLabel("Find catalogue product", { exact: true }).fill("Shank Button");
  await page.getByText(/No loaded products match this search yet/i).waitFor();
  await page.getByLabel("Find catalogue product", { exact: true }).fill("");
  await page.getByRole("button", { name: "Load next 250 products" }).click();
  await page.waitForFunction(() => Array.from(document.querySelectorAll('[aria-label="Product model"] option')).some(option => option.textContent?.includes("Bulk Fixture 499")));
  assert.equal(await page.locator('[aria-label="Product model"] option').count(), 501, "second page should append the next 250 products without duplicates or omissions");
  await page.getByRole("button", { name: "Load next 250 products" }).click();
  await page.waitForFunction(() => Array.from(document.querySelectorAll('[aria-label="Product model"] option')).some(option => option.value === "calibration-unconfirmed-scale-fixture"));
  const loadedProductIds = await page.locator('[aria-label="Product model"] option').evaluateAll(options => options.map(option => option.value).filter(Boolean));
  assert.equal(loadedProductIds.length, 502, "all three pages should contain 502 products");
  assert.equal(new Set(loadedProductIds).size, 502, "product pagination must not duplicate records");
  assert.ok(loadedProductIds.includes("calibration-confirmed-scale-fixture"), "the final page must not omit the confirmed model");
  await page.getByLabel("Find catalogue product", { exact: true }).fill("Shank Button");
  await page.getByLabel("Product model", { exact: true }).selectOption("calibration-unconfirmed-scale-fixture");
  await page.getByTestId("product-scale-status").filter({ hasText: "Scale not confirmed" }).waitFor();
  await page.locator('[data-testid="coupon-B"] .fl-preview-empty').getByText(/requires confirmed physical scale/i).waitFor();
  assert.equal(await page.getByTestId("calibration-product-loaded").count(), 0, "an unconfirmed product must not render at an assumed scale");
  await page.getByLabel("Find catalogue product", { exact: true }).fill("Scale Confirmed");
  await page.getByLabel("Product model", { exact: true }).selectOption("calibration-confirmed-scale-fixture");
  await page.getByTestId("calibration-product-loaded").waitFor();
  assert.match(await page.getByTestId("calibration-product-loaded").innerText(), /maximum model extent 20\.00 mm/);
  await page.waitForFunction(() => {
    const view = document.querySelector('[data-testid="coupon-B"]');
    const canvas = view?.querySelector("canvas");
    return canvas && canvas.dataset.calibrationFrame === view.dataset.calibrationState && view.dataset.calibrationState.includes('"shape":"product"');
  });
  await page.getByLabel("Preview geometry", { exact: true }).selectOption("disc");
  await page.locator('[data-testid="calibration-finish"][data-code="WINC-ANTIQUE-COPPER"]').click();
  const oxideAmount = page.locator(".fl-simple-controls .fl-number").filter({ hasText: "Oxidation amount" }).locator('input[type="number"]');
  await oxideAmount.fill("0");
  await oxideAmount.blur();
  await page.waitForFunction(() => JSON.parse(document.querySelector('[data-testid="coupon-B"]')?.dataset.calibrationState ?? "{}").recipe?.oxideCoverage === 0);
  const cleanCopperPixels = await readPreviewPixels();
  await oxideAmount.fill("0.44");
  await oxideAmount.blur();
  await page.waitForFunction(() => JSON.parse(document.querySelector('[data-testid="coupon-B"]')?.dataset.calibrationState ?? "{}").recipe?.oxideCoverage === 0.44);
  await page.waitForFunction(() => {
    const view = document.querySelector('[data-testid="coupon-B"]');
    return view?.querySelector("canvas")?.dataset.calibrationFrame === view?.dataset.calibrationState;
  });
  const agedCopperPixels = await readPreviewPixels();
  const oxideChangedChannels = agedCopperPixels.reduce((count, value, index) => count + (index % 4 !== 3 && Math.abs(value - cleanCopperPixels[index]) > 2 ? 1 : 0), 0);
  assert.ok(oxideChangedChannels > 1000, "Age must visibly reveal a spatial patina pattern on the copper disc");

  await page.getByRole("button", { name: "Advanced", exact: true }).click();
  const oxidationDetailGroup = page.locator("details.fl-group").filter({ has: page.locator("summary", { hasText: "Oxidation and ageing" }) });
  await oxidationDetailGroup.evaluate(element => { element.open = true; });
  const patinaDetail = page.getByLabel("Oxidation detail", { exact: true });
  await patinaDetail.fill("0");
  await patinaDetail.blur();
  await page.waitForFunction(() => JSON.parse(document.querySelector('[data-testid="coupon-B"]')?.dataset.calibrationState ?? "{}").recipe?.patinaDetail === 0);
  const broadPatinaPixels = await readPreviewPixels();
  await patinaDetail.fill("0.5");
  await patinaDetail.blur();
  await page.waitForFunction(() => JSON.parse(document.querySelector('[data-testid="coupon-B"]')?.dataset.calibrationState ?? "{}").recipe?.patinaDetail === 0.5);
  await page.waitForFunction(() => {
    const view = document.querySelector('[data-testid="coupon-B"]');
    return view?.querySelector("canvas")?.dataset.calibrationFrame === view?.dataset.calibrationState;
  });
  const finePatinaPixels = await readPreviewPixels();
  const oxidationDetailChangedChannels = finePatinaPixels.reduce((count, value, index) => count + (index % 4 !== 3 && Math.abs(value - broadPatinaPixels[index]) > 2 ? 1 : 0), 0);
  assert.ok(oxidationDetailChangedChannels > 1000, "Oxidation detail must alter the shared GPU material preview");
  await page.setViewportSize({ width: 1440, height: 900 });
  if (evidence) await page.screenshot({ path: path.join(evidence, "material-lab-unconfirmed-product-scale.png"), fullPage: true });
  assert.deepEqual(errors, []);
  assert.deepEqual([...new Set(productPageRanges)].sort((a, b) => a - b), [0, 250, 500], "the selector must request each 250-row page exactly from the expected offset");
  console.log(JSON.stringify({ recipes: 10, defaultDiscCoverage: initialDiscCoverage, microRoughnessChangedPixels, oxideChangedChannels, oxidationDetailChangedChannels, simpleAdvanced: "pass", pasteColourFormats: ["HEX", "RGB", "Pantone coated subset", "unsupported Pantone rejected"], colourSwatchSync: "pass", resetMatchConditions: "balanced neutral studio restored", curatedOnlineReferenceImages: loadedCuratedReferences, onlineReferenceAttribution: "pass", savedOnlineAttributionSurvivesReload: "pass", savedLocalBlobSurvivesReload: "pass", manuallyEnteredReferenceLoaded, localReferenceUpload: "pass", referenceRemovalClearsMetadata: "pass", publicProductPages: { offsets: [...new Set(productPageRanges)].sort((a, b) => a - b), uniqueProducts: loadedProductIds.length, duplicates: 0, omittedRecords: 0 }, unconfirmedProductScaleGate: "correctly blocks preview", confirmedProductPreview: "20.00 mm OBJ fixture rendered through the public catalogue scale path", referenceImageSize, sharedABViews: "pass", mobileHorizontalOverflow: overflow, browserErrors: errors, evidence: evidence ?? null }, null, 2));
} finally {
  await browser.close();
}
