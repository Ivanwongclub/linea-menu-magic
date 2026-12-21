// From the repo root, supply the local directory of public display chunks (index.json + *.gz).
// node_modules/.bin/esbuild scripts/e2e-local/calibrate/artwork-layout-trials.mjs --bundle --platform=node --define:import.meta.env={} | node - "$DISPLAY_DIR" > trials.json
// Review trials.json against the editor before replacing lib/artworkTrials.json.
// Reports two independent trials, never a production permission or a combined layout.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { FontLoader } from "three/examples/jsm/loaders/FontLoader.js";
import { loadDisplay } from "../../../src/features/editor/lib/displayGeometry.ts";
import {projection,measureTrial} from "../../../src/features/editor/lib/surfaceTrial.ts";
import {restrictFace,template} from "../../../src/features/editor/lib/processingRules.ts";
import {fitsFace} from "../../../src/features/editor/lib/faceSafety.ts";
import {newLogoLayer} from "../../../src/features/editor/lib/recipe.ts";
import assert from "node:assert/strict";

async function main(directory) {
  const models = JSON.parse(await readFile(join(directory, "index.json"), "utf8"));
  const font = new FontLoader().parse(JSON.parse(await readFile("public/fonts/poppins-semibold.typeface.json", "utf8")));
  const rows = new Map();
  for (const model of models) {
    if (!/^[a-f0-9]{16}$/.test(model.key) || rows.has(model.key)) throw Error("Invalid or duplicate model key");
    const chunks = await loadDisplay(model, new AbortController().signal, () => {},
      async hash => new Response(await readFile(join(directory, hash + ".gz"))));
    try {
      const get=projection(chunks,model.layers);
      const result=measureTrial(get,font);
      rows.set(model.key,result);
      if(process.argv.includes("--audit")){
        const short=measureTrial(get,font,undefined,"A");
        const long=measureTrial(get,font,undefined,"WINC DESIGN");
        const rules=template("full");
        const a=rules.areas[0];
        const front=get("front");
        const part=front.owner.find(v=>v>=0);
        assert.ok(part>=0);
        const logo=newLogoLayer("test",24,1.25);
        logo.placement.centre_mm.x=25;
        assert.equal(fitsFace(front,logo),false);
        for(const face of ["front","back","left","right"]){
          const base=get(face);
          const allow={...a,part,face};
          const map=restrictFace(base,{...rules,areas:[allow]},"engrave",face);
          assert.ok(map.cells.every((v,k)=>!v||base.owner[k]===part));
          assert.ok(restrictFace(base,{...rules,areas:[{...allow,mode:"deny"},allow]},"engrave",face).cells.every(v=>!v));
          if(face!=="front")assert.ok(restrictFace(base,rules,"engrave",face).cells.every(v=>!v));
        }
        console.error(JSON.stringify({id:model.id,...result,short:short.size,long:long.size,zh:[..."設計"].every(c=>!!font.data.glyphs[c])}));
      }
    } finally {
      chunks.forEach(chunk => chunk.dispose());
    }
  }
  if (!rows.size) throw Error("Empty catalogue");
  console.log(JSON.stringify(Object.fromEntries(rows), null, 2));
}

main(process.argv[2]).catch(error => { console.error(error); process.exitCode = 1; });
