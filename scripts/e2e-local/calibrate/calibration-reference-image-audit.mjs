import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { CALIBRATION_REFERENCE_SOURCES } from "../../../src/features/editor/pages/calibrationReferences.ts";

const base = process.env.G1_BASE_URL ?? "http://127.0.0.1:4185";
const evidence = process.env.G1_EVIDENCE_DIR ?? "/Users/a1234/.codex/visualizations/2026/12/08/winc-10-recipes-curved-effects/public-reference-comparisons";
await mkdir(evidence, { recursive: true });

const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1120 }, deviceScaleFactor: 1 });
  await page.goto(base, { waitUntil: "domcontentloaded" });
  const cards = CALIBRATION_REFERENCE_SOURCES.map(reference => `
    <article class="card">
      <header><strong>${reference.finishId.replace("WINC-", "")}</strong><span>${reference.label.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")}</span></header>
      <div class="image"><img src="${reference.imageUrl}" alt="${reference.label.replaceAll('"', "&quot;")}" referrerpolicy="no-referrer"></div>
      <footer data-source="${reference.finishId}">Loading source image…</footer>
    </article>`).join("");
  await page.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>
    *{box-sizing:border-box}body{margin:0;background:#f1f1f1;color:#191919;font:14px Arial,sans-serif;padding:22px}
    h1{margin:0 0 6px;font-size:22px}p{margin:0 0 18px;color:#555}
    main{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:12px}
    .card{min-width:0;background:white;border:1px solid #c9c9c9;padding:10px;display:flex;flex-direction:column}
    header{height:56px;display:flex;flex-direction:column;gap:4px;overflow:hidden}header strong{font-size:12px;letter-spacing:.05em}header span{font-size:11px;color:#555;line-height:1.3}
    .image{height:195px;background:#e6e6e6;display:flex;align-items:center;justify-content:center;overflow:hidden}
    img{width:100%;height:100%;object-fit:contain}footer{font-size:11px;line-height:1.35;color:#555;padding-top:8px;min-height:44px}
    footer[data-status="failed"]{color:#a10000;font-weight:bold}
    @media(max-width:900px){main{grid-template-columns:repeat(2,minmax(0,1fr))}}
  </style></head><body><h1>WINC Material &amp; Finish Lab — online reference audit</h1><p>Primary online digital appearance references only. Intrinsic image size indicates resolution, not colourimetric accuracy or WINC factory matching.</p><main>${cards}</main></body></html>`, { waitUntil: "domcontentloaded" });

  const imageResults = await page.evaluate(async () => {
    const images = Array.from(document.querySelectorAll(".card img"));
    await Promise.all(images.map(async image => {
      const footer = image.closest(".card")?.querySelector("footer");
      try {
        await Promise.race([
          image.decode(),
          new Promise((_, reject) => setTimeout(() => reject(new Error("image decode timeout")), 25000)),
        ]);
        footer.dataset.status = "loaded";
        footer.textContent = `${image.naturalWidth} × ${image.naturalHeight} px · loaded`;
      } catch (error) {
        footer.dataset.status = "failed";
        footer.textContent = `FAILED · ${error instanceof Error ? error.message : String(error)}`;
      }
    }));
    return images.map(image => {
      const footer = image.closest(".card")?.querySelector("footer");
      return {
        finish: footer?.dataset.source,
        url: image.currentSrc || image.src,
        loaded: image.complete && image.naturalWidth > 0,
        width: image.naturalWidth,
        height: image.naturalHeight,
        note: footer?.textContent,
      };
    });
  });
  const screenshot = `${evidence}/WINC-10-primary-reference-image-quality-1600x1120.png`;
  await page.screenshot({ path: screenshot, fullPage: true, animations: "disabled" });
  console.log(JSON.stringify({
    primaryReferenceCount: imageResults.length,
    loadedCount: imageResults.filter(item => item.loaded).length,
    failed: imageResults.filter(item => !item.loaded),
    images: imageResults,
    screenshot,
  }, null, 2));
  await page.close();
  if (imageResults.some(item => !item.loaded)) process.exitCode = 1;
} finally {
  await browser.close();
}
