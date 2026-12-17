import {build} from "esbuild";
import {writeFileSync} from "node:fs";
const {outputFiles}=await build({entryPoints:["scripts/e2e-local/calibrate/artwork/centre-demo.tsx"],
  bundle:true,write:false,outdir:"dist",minify:true,jsx:"automatic",
  plugins:[{name:"offline",setup(b){
    b.onResolve({filter:/integrations\/supabase\/client$/},()=>({path:"offline",namespace:"offline"}));
    b.onLoad({filter:/.*/,namespace:"offline"},()=>({contents:"export const supabase=null"}));
  }}]});
const code=ext=>outputFiles.find(f=>f.path.endsWith(ext)).text;
writeFileSync(process.argv[2],`<!doctype html><html lang="zh-HK"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="connect-src 'none'"><title>WINC · Artwork Centre</title><style>
*{box-sizing:border-box}body{margin:0;background:#f5f5f0;font:14px system-ui;color:#183d35}h2{margin:0}.switch{background:#163b35;color:#fff;padding:12px 3vw;display:flex;align-items:center;gap:12px;flex-wrap:wrap}.switch button{padding:9px 16px;color:white;background:transparent;border:1px solid #72a293;border-radius:8px;cursor:pointer}.switch button[aria-pressed=true]{background:white;color:#163b35}.switch span{margin-left:auto}${code(".css")}</style><div id="root"></div><script>${code(".js").replace(/<\/script/gi,"<\\/script")}</script></html>`);
