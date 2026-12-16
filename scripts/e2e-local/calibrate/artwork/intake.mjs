import {build} from "esbuild";
import {readFileSync,writeFileSync} from "node:fs";
const models=["button-4hole","metal-badge","eyelet-grommet","d-ring-buckle"].map(n=>readFileSync("public/models/"+n+".obj","utf8"));
const result=await build({entryPoints:["scripts/e2e-local/calibrate/artwork/intake.tsx"],write:false,jsx:"automatic",bundle:true,minify:true,outdir:"dist",define:{models:JSON.stringify(models)}});
const code=ext=>result.outputFiles.find(f=>f.path.endsWith(ext)).text;
writeFileSync(process.argv[2],`<!doctype html><html lang="zh-HK"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'none'"><title>WINC · 私人原檔上載</title><style>body{margin:0;background:#f6f6f1}${code(".css")}</style><div id="root"></div><script>${code(".js").replace(/<\/script/gi,"<\\/script")}</script></html>`);
