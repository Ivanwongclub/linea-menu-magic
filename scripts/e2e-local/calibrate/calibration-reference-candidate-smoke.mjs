import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const base = process.env.G1_BASE_URL ?? "http://127.0.0.1:4185";
const evidence = process.env.G1_EVIDENCE_DIR ?? "/Users/a1234/.codex/visualizations/2026/12/12/winc-reference-candidate-lab-check";
await mkdir(evidence, { recursive: true });

const candidates = [
  {
    finishCode: "WINC-ANTIQUE-BRASS",
    alternateLabel: "Rutland London",
    imageUrl: "https://cdn.shopify.com/s/files/1/0269/8041/7600/files/AntiqueBrass-Tile_2048x2048.jpg?v=1685607143",
    sourceUrl: "https://rutlandlondon.co.uk/products/antique-brass-sample",
    width: 2048,
    height: 2048,
    context: /living\/unlacquered finish.*not a WINC physical sample/i,
    screenshot: "antique-brass-rutland",
  },
  {
    finishCode: "WINC-ANTIQUE-BRASS",
    alternateLabel: "Casson Hardware",
    imageUrl: "https://cassonhardware.com/cdn/shop/files/Charlie-Finish-Sample-Finish-Samples-casson_hardware-11_1200x.png?v=1773878081",
    sourceUrl: "https://cassonhardware.com/products/cbh-finish-sample?variant=40652288000154",
    width: 1024,
    height: 1024,
    context: /flat Antique Brass sample tile.*smooth, even brown-gold face with fine horizontal brushing and little visible dark oxidation.*not a WINC physical sample/i,
    screenshot: "antique-brass-casson",
  },
  {
    finishCode: "WINC-ANTIQUE-BRASS",
    alternateLabel: "Arlowe Hardware",
    imageUrl: "https://arlowehardware.com/wp-content/uploads/2026/03/arlowe-finish-swatch-antique-brass.webp",
    sourceUrl: "https://arlowehardware.com/product/finish-swatch/",
    width: 1200,
    height: 1200,
    context: /solid brass.*electroplated to preserve patina.*1200×1200 image shows a dark warm-brown arch tile with visible vertical brushing.*prevent treating it as an oxidation-distribution or measured colour target.*not a WINC physical sample/i,
    screenshot: "antique-brass-arlowe",
  },
  {
    finishCode: "WINC-ANTIQUE-BRASS",
    alternateLabel: "Chroma Sparks",
    imageUrl: "https://images.squarespace-cdn.com/content/v1/5d8f2a13b91206616daabed1/8b06111d-66ce-49e8-9ea8-f4c0030c54ef/MottledBrass_WebsiteFinishes_2026_01.jpg",
    sourceUrl: "https://chromasparks.com/agedbrass-dark",
    width: 1500,
    height: 1500,
    context: /softly mottled tone variation.*handcrafted panels.*1500×1500 image shows broad fine-scale gold\/brown mottling.*qualitative patina morphology\/scale reference.*not a WINC physical sample/i,
    screenshot: "antique-brass-chroma-sparks",
  },
  {
    finishCode: "WINC-ANTIQUE-SILVER",
    alternateLabel: "Elegant Kitchen and Bath",
    imageUrl: "https://cdn11.bigcommerce.com/s-659cb/images/stencil/1280x1280/products/455358/966429/HwrPCkUZSS__12846.1698652208.jpg?c=2",
    sourceUrl: "https://www.lightingjungle.com/elegant-kitchen-and-bath-mtl-202-as-metal-finish-sample-in-antique-silver/",
    width: 1200,
    height: 1199,
    context: /MTL-202-AS Antique Silver metal finish sample.*not a WINC physical sample/i,
    screenshot: "antique-silver-ekb",
  },
];

const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => {
    if (/shader error|WebGL: INVALID|THREE\.WebGLProgram/i.test(message.text())) errors.push(message.text());
  });
  page.on("requestfailed", request => {
    if (candidates.some(candidate => request.url().includes(new URL(candidate.imageUrl).hostname))) {
      errors.push(`Candidate image request failed: ${request.url()} ${request.failure()?.errorText}`);
    }
  });
  await page.addInitScript(() => localStorage.setItem("wincyc_cookie_consent", JSON.stringify({
    status: "rejected_all",
    consent: { necessary: true, analytics: false, marketing: false, functional: false },
    savedAt: new Date().toISOString(),
  })));
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    const localApp = url.origin === new URL(base).origin;
    const publicImage = route.request().resourceType() === "image" && url.protocol === "https:";
    const candidatePage = candidates.some(candidate => url.href === candidate.sourceUrl);
    return localApp || publicImage || candidatePage ? route.continue() : route.abort();
  });

  await page.goto(new URL("/designer-studio/calibration/g1", base).href, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Material & Finish Lab" }).waitFor({ timeout: 60_000 });
  await page.getByLabel("Preview geometry", { exact: true }).selectOption("disc");

  const results = [];
  for (const candidate of candidates) {
    await page.locator(`[data-testid="calibration-finish"][data-code="${candidate.finishCode}"]`).click();
    const option = page.getByTestId("alternate-reference-option").filter({ hasText: candidate.alternateLabel });
    await option.getByRole("button", { name: "Load alternate image" }).click();
    await page.waitForFunction(expectedUrl => {
      const image = document.querySelector('[data-testid="calibration-reference-pane"] img');
      return image?.complete && image.naturalWidth > 0 && image.src === expectedUrl;
    }, candidate.imageUrl, { timeout: 15000 });

    const image = await page.locator('[data-testid="calibration-reference-pane"] img').evaluate(element => ({
      width: element.naturalWidth,
      height: element.naturalHeight,
      src: element.src,
    }));
    assert.deepEqual(image, { width: candidate.width, height: candidate.height, src: candidate.imageUrl });
    assert.equal(await page.getByRole("link", { name: "Open cited source page" }).getAttribute("href"), candidate.sourceUrl);
    assert.match(await page.getByTestId("active-reference-context").innerText(), candidate.context);
    assert.match(await page.locator(".fl-reference-disclaimer").innerText(), /Supplementary digital comparator.*not the selected target or a WINC physical sample/i);

    const suffix = candidate.screenshot;
    await page.screenshot({ path: path.join(evidence, `${suffix}-workspace-1440x900.png`), fullPage: true });
    await page.locator('[data-testid="calibration-reference-pane"]').screenshot({ path: path.join(evidence, `${suffix}-reference-pane.png`) });
    results.push({
      finish: candidate.finishCode,
      image,
      sourceUrl: candidate.sourceUrl,
      context: "pass",
      disclaimer: "pass",
      screenshots: [
        path.join(evidence, `${suffix}-workspace-1440x900.png`),
        path.join(evidence, `${suffix}-reference-pane.png`),
      ],
    });
  }

  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ results, browserErrors: errors }, null, 2));
} finally {
  await browser.close();
}
