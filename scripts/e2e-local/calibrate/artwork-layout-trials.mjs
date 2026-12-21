// From the repo root, supply the local directory of public display chunks (index.json + *.gz).
// node_modules/.bin/esbuild scripts/e2e-local/calibrate/artwork-layout-trials.mjs --bundle --platform=node --define:import.meta.env={} | node - "$DISPLAY_DIR" > trials.json
// Review trials.json against the editor before replacing lib/artworkTrials.json.
// Append --joint to check both languages and report face choices on stderr.
// Preview results never authorize manufacturing.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { FontLoader } from "three/examples/jsm/loaders/FontLoader.js";
import { loadDisplay } from "../../../src/features/editor/lib/displayGeometry.ts";
import {projection,measureTrial} from "../../../src/features/editor/lib/surfaceTrial.ts";
import {parseHK} from "../../../src/features/editor/lib/hkFont.ts";
import {arrange,disjoint} from "../../../src/features/editor/lib/multiLayout.ts";
import {pairAtSize,pairSizes,splitPair} from "../../../src/features/editor/lib/jointLayout.ts";
import {previewRules,restrictFace,template} from "../../../src/features/editor/lib/processingRules.ts";
import {fitsFace} from "../../../src/features/editor/lib/faceSafety.ts";
import {newLogoLayer,newTextLayer} from "../../../src/features/editor/lib/recipe.ts";
import assert from "node:assert/strict";

async function main(directory) {
  const models = JSON.parse(await readFile(join(directory, "index.json"), "utf8"));
  const font = new FontLoader().parse(JSON.parse(await readFile("public/fonts/poppins-semibold.typeface.json", "utf8")));
  const hk=process.argv.includes("--joint")?parseHK((await readFile("public/fonts/NotoSansCJKhk-Regular.otf")).buffer):null;
  const rows = new Map();
  for (const model of models) {
    if (!/^[a-f0-9]{16}$/.test(model.key) || rows.has(model.key)) throw Error("Invalid or duplicate model key");
    const chunks = await loadDisplay(model, new AbortController().signal, () => {},
      async hash => new Response(await readFile(join(directory, hash + ".gz"))));
    try {
      const get=projection(chunks,model.layers);
      const result=measureTrial(get,font);
      rows.set(model.key,result);
      if(hk){
        const fonts={"poppins-semibold":font,"noto-hk":hk};
        const probe=layers=>{
          for(const size of pairSizes(24)){
            const fit=arrange(get,previewRules,layers,fonts,24,size);
            if(!fit)continue;
            assert.ok(disjoint(fit,fonts));
            assert.equal(fit.length,layers.length);
            return {size,faces:layers.map(l=>fit.find(t=>t.id===l.id).placement.face??"front")};
          }
          return null;
        };
        const check=(typeface,value,trial)=>{
          const t=newTextLayer("type",24,value),l=newLogoLayer("diamond",24,1.25);
          const pair=trial.pairSize?pairAtSize(get("front"),previewRules,t,l,typeface,24,trial.pairSize):null;
          assert.equal(!!pair,!!trial.pairSize);
          assert.equal(trial.combined,trial.pairSize===24);
          const split=!trial.combined&&trial.logo===24?splitPair(get,previewRules,t,l,typeface):null;
          return {...trial,layout:probe([t,l]),split:split?.text.placement.face??null};
        };
        console.error(JSON.stringify({id:model.id,
          twoGroups:probe([newTextLayer("a",24,"WINC"),newLogoLayer("b",24,1.25),
            newTextLayer("c",24,"設計"),newLogoLayer("d",24,1.25)]),english:check(font,"WINC",result),
          chinese:check(hk,"設計",measureTrial(get,hk,previewRules,"設計"))}));
      }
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
        for(const face of ["front","back","left","right","top","bottom"]){
          const base=get(face);
          const allow={...a,part,face};
          const map=restrictFace(base,{...rules,areas:[allow]},"engrave",face);
          assert.ok(map.cells.every((v,k)=>!v||base.owner[k]===part));
          assert.ok(restrictFace(base,{...rules,areas:[{...allow,mode:"deny"},allow]},"engrave",face).cells.every(v=>!v));
          if(face!=="front")assert.ok(restrictFace(base,rules,"engrave",face).cells.every(v=>!v));
        }
        console.error(JSON.stringify({id:model.id,...result,short:short.size,long:long.size}));
      }
    } finally {
      chunks.forEach(chunk => chunk.dispose());
    }
  }
  if (!rows.size) throw Error("Empty catalogue");
  console.log(JSON.stringify(Object.fromEntries(rows), null, 2));
}

main(process.argv[2]).catch(error => { console.error(error); process.exitCode = 1; });
