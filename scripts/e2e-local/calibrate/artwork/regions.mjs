import {build} from "esbuild";
import {readFileSync,writeFileSync} from "node:fs";
const samples=["button-4hole","metal-badge","d-ring-buckle","eyelet-grommet","cord-stopper","snap-button","Polo_Button_10.8"]
  .map(name=>readFileSync("public/models/"+name+".obj","utf8"));
const {outputFiles}=await build({entryPoints:["scripts/e2e-local/calibrate/artwork/regions.tsx"],bundle:true,
  write:false,outdir:"dist",minify:true,jsx:"automatic",define:{samples:JSON.stringify(samples)}});
const code=ext=>outputFiles.find(f=>f.path.endsWith(ext)).text;
writeFileSync(process.argv[2],`<!doctype html><html lang="zh-HK"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>WINC · 加工區域管理</title><style>body{background:#f6f6f1;margin:0}${code(".css")}</style><div id="root"></div><script>${code(".js").replace(/<\/script/gi,"<\\/script")}</script></html>`);
