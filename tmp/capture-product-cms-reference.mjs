import path from "node:path";
import fs from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

const root = "/Users/a1234/Documents/GitHub/linea-menu-magic";
const htmlPath = path.join(root, "tmp/product-cms-reference.html");
const outputDir = path.join(root, "outputs/wincyc-product-cms-request");
const outputPath = path.join(outputDir, "WIN-CYC_Product_CMS_Full_Page_Reference.png");

await fs.mkdir(outputDir, { recursive: true });
const browser = await chromium.launch({ args: ["--no-sandbox"] });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1.25 });
  await page.goto(pathToFileURL(htmlPath).href, { waitUntil: "load" });
  await page.screenshot({ path: outputPath, fullPage: true });
  console.log(outputPath);
} finally {
  await browser.close();
}
