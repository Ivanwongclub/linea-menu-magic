import {build} from "esbuild";
import {readFileSync,writeFileSync} from "node:fs";

const cards=JSON.parse(readFileSync(process.argv[2],"utf8"));
const result=await build({stdin:{contents:`
  import {createRoot} from 'react-dom/client';
  import Catalogue,{checkCards} from './src/features/admin/artwork/Catalogue';
  createRoot(document.getElementById('root')).render(<Catalogue cards={checkCards(payload)}/>);
`,loader:"tsx",resolveDir:process.cwd()},bundle:true,jsx:"automatic",minify:true,write:false,outdir:"dist",define:{payload:JSON.stringify(cards)}});
const code=ext=>result.outputFiles.find(f=>f.path.endsWith(ext)).text;
writeFileSync(process.argv[3],`<!doctype html><html lang="zh-HK"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; script-src 'unsafe-inline'; style-src 'unsafe-inline'"><title>WINC · 3D 素材庫</title><style>body{margin:0;background:#f5f5f0}${code(".css")}</style><div id="root"></div><script>${code(".js").replace(/<\/script/gi,"<\\/script")}</script></html>`);
