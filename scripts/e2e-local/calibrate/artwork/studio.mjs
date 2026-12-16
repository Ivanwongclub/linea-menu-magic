// Local review only. Both inputs and output must stay outside the repository.
import {build} from "esbuild";
import {readFileSync,writeFileSync} from "node:fs";
import {resolve,relative} from "node:path";
const [catalogue,samples,output]=process.argv.slice(2);
if(![catalogue,samples,output].every(file=>relative(process.cwd(),resolve(file)).startsWith("../")))throw Error("Private files must stay outside the checkout");
const assets=JSON.parse(readFileSync(samples,"utf8"));
const cards=JSON.parse(readFileSync(catalogue,"utf8")).filter(c=>Object.hasOwn(assets,c.sha));
const result=await build({stdin:{contents:`
  import {createRoot} from 'react-dom/client';
  import ArtworkStudio from './src/features/admin/artwork/ArtworkStudio';
  import './src/features/admin/artwork/intake.css';
  const cards=payload;
  const source={
    models:new Map(cards.map(c=>[c.sha,null])),demo:true,
    categories:cards.map(c=>({id:c.sha,name:c.category})),
    async load(sha){
      const data=Uint8Array.from(atob(samples[sha]),c=>c.charCodeAt(0));
      return new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
    },
    async save(review,product){
      return {...review,revision:review.revision+1,product_id:product?.code||review.product_id};
    }
  };
  createRoot(document.getElementById("root")).render(<ArtworkStudio cards={cards} initial={[]} source={source} en={false}/>);
`,loader:"tsx",resolveDir:process.cwd()},bundle:true,jsx:"automatic",minify:true,write:false,outdir:"dist",define:{payload:JSON.stringify(cards),samples:JSON.stringify(assets)}});
const code=ext=>result.outputFiles.find(f=>f.path.endsWith(ext)).text;
writeFileSync(output,`<!doctype html><html lang="zh-HK"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: blob:; script-src 'unsafe-inline'; style-src 'unsafe-inline'"><title>WINC · 私人 3D 示範</title><style>body{margin:0;background:#f5f5f0}${code(".css")}</style><div class="intake"><strong>WINC　 /　 私人離線示範 · 7 件實際模型</strong><p>選擇「3D 預覽及產品」試轉模型、切換表面處理或模擬建立草稿。重新整理會重設資料。此檔包含私人模型，請勿公開。</p><div id="root"></div></div><script>${code(".js").replace(/<\/script/gi,"<\\/script")}</script></html>`,{mode:0o600});
