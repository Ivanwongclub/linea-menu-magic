// From the repo root, supply the local directory of public display chunks (index.json + *.gz).
// node_modules/.bin/esbuild scripts/e2e-local/calibrate/artwork-layout-trials.mjs --bundle --platform=node --define:import.meta.env={} | node - "$DISPLAY_DIR" > trials.json
// Review trials.json against the editor before replacing lib/artworkTrials.json.
// Reports two independent trials, never a production permission or a combined layout.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { FontLoader } from "three/examples/jsm/loaders/FontLoader.js";
import { loadDisplay } from "../../../src/features/editor/lib/displayGeometry.ts";
import { displayLayers } from "../../../src/features/editor/lib/displayLayers.ts";
import { analyseFace, clearance, fitLayer, fitsFace } from "../../../src/features/editor/lib/faceSafety.ts";
import { trialOrder, trialFit } from "../../../src/features/editor/lib/layoutTrials.ts";
import { newLogoLayer, newTextLayer } from "../../../src/features/editor/lib/recipe.ts";
import { template } from "../../../src/features/editor/lib/processingRules.ts";

const rules = { ...template("full"), minText: 1 };
const extent = 24;

function measure(geometries, font) {
  const views = new Map();
  function projection(view) {
    if (!views.has(view)) views.set(view, analyseFace(geometries, extent, [], undefined, view));
    return views.get(view);
  }
  const row = { size: 0, face: "", logo: 0 };
  const text = newTextLayer("text", extent, "WINC");
  text.placement.surfaceFit = true;
  for (const { size, face, twoRows } of trialOrder(extent, "front", text.content.value)) {
    const layer = { ...text, placement: { ...text.placement, face, twoRows } };
    const raw = projection(face);
    if (size === extent) {
      const map = clearance(raw, true);
      const fit = fitLayer(map, layer, font, rules.margin, rules.minText, undefined, true);
      if (!fit || !fitsFace(map, fit, font, rules.margin)) continue;
    } else if (!trialFit(raw, layer, font, rules, extent, size)) continue;
    row.size = size;
    row.face = face;
    break;
  }
  const logo = newLogoLayer("diamond", extent, 1.25);
  const front = projection("front");
  const sizes = new Set(Array.from(trialOrder(extent, "front", "L"), step => step.size));
  for (const size of sizes) {
    const fit = size === extent
      ? fitLayer(front, logo, undefined, rules.margin, rules.minText, undefined, true)
      : trialFit(front, logo, undefined, rules, extent, size);
    if (fit) {
      row.logo = size;
      break;
    }
  }
  return row;
}

async function main(directory) {
  const models = JSON.parse(await readFile(join(directory, "index.json"), "utf8"));
  const font = new FontLoader().parse(JSON.parse(await readFile("public/fonts/poppins-semibold.typeface.json", "utf8")));
  const rows = new Map();
  for (const model of models) {
    if (!/^[a-f0-9]{16}$/.test(model.key) || rows.has(model.key)) throw Error("Invalid or duplicate model key");
    const chunks = await loadDisplay(model, new AbortController().signal, () => {},
      async hash => new Response(await readFile(join(directory, hash + ".gz"))));
    const layers = displayLayers(chunks, model.layers, model.points);
    try {
      rows.set(model.key, measure(layers.children.map(child => child.geometry), font));
    } finally {
      chunks.forEach(chunk => chunk.dispose());
      layers.children.forEach(child => child.geometry.dispose());
      layers.children[0]?.material.dispose();
    }
  }
  if (!rows.size) throw Error("Empty catalogue");
  console.log(JSON.stringify(Object.fromEntries(rows), null, 2));
}

main(process.argv[2]).catch(error => { console.error(error); process.exitCode = 1; });
