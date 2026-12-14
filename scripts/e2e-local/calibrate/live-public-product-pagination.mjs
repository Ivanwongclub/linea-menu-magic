import assert from "node:assert/strict";
import { chromium } from "playwright";

const base = process.env.G1_BASE_URL ?? "http://127.0.0.1:4185";
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });

try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const pageErrors = [];
  page.on("pageerror", error => pageErrors.push(error.message));
  await page.addInitScript(() => localStorage.setItem("wincyc_cookie_consent", JSON.stringify({
    status: "rejected_all",
    consent: { necessary: true, analytics: false, marketing: false, functional: false },
    savedAt: new Date().toISOString(),
  })));

  await page.goto(new URL("/products", base).href, { waitUntil: "domcontentloaded", timeout: 30000 });
  const countLabel = page.locator("body").getByText(/^\d+ products?$/i).first();
  await countLabel.waitFor({ timeout: 20000 });
  const total = Number((await countLabel.innerText()).match(/\d+/)?.[0]);
  assert.ok(Number.isFinite(total) && total > 0, `expected a non-empty live public catalogue, received ${total}`);

  const pageSize = 24;
  const expectedPageTotal = Math.ceil(total / pageSize);
  const readProductPaths = () => page
    .locator('[aria-label="Product catalog"] a[href^="/products/"]')
    .evaluateAll(links => links.map(link => new URL(link.href).pathname).filter(path => path.split("/").length === 3));
  const pagePaths = [await readProductPaths()];
  const pageLabel = () => page.getByText(/^Page \d+ of \d+$/).first();
  await pageLabel().waitFor();
  assert.equal(await pageLabel().innerText(), `Page 1 of ${expectedPageTotal}`);

  for (let pageNumber = 2; pageNumber <= expectedPageTotal; pageNumber += 1) {
    const expectedRows = Math.min(pageSize, total - (pageNumber - 1) * pageSize);
    const previousFirstPath = pagePaths.at(-1)[0];
    await page.getByRole("button", { name: "Next" }).click();
    await page.getByText(`Page ${pageNumber} of ${expectedPageTotal}`, { exact: true }).waitFor();
    await page.waitForFunction(({ expectedRows: rowCount, previousFirstPath: previous }) => {
      const paths = Array.from(document.querySelectorAll('[aria-label="Product catalog"] a[href^="/products/"]'))
        .map(link => new URL(link.href).pathname)
        .filter(path => path.split("/").length === 3);
      return paths.length === rowCount && paths[0] !== previous;
    }, { expectedRows, previousFirstPath });
    pagePaths.push(await readProductPaths());
  }

  const allPaths = pagePaths.flat();
  const uniquePaths = new Set(allPaths);
  assert.deepEqual(pagePaths.map(paths => paths.length), Array.from({ length: expectedPageTotal }, (_, index) =>
    Math.min(pageSize, total - index * pageSize)));
  assert.equal(allPaths.length, total, "the rendered page count should equal the live exact-count label");
  assert.equal(uniquePaths.size, total, "product paths must not repeat across pages");
  assert.equal(await page.getByRole("button", { name: "Next" }).isDisabled(), true, "Next should be disabled on the final page");
  assert.deepEqual(pageErrors, []);

  console.log(JSON.stringify({
    livePublicProductCount: total,
    pageCounts: pagePaths.map(paths => paths.length),
    uniqueProductPaths: uniquePaths.size,
    duplicatePaths: allPaths.length - uniquePaths.size,
    finalPageNextDisabled: true,
    browserPageErrors: pageErrors.length,
  }, null, 2));
} finally {
  await browser.close();
}
