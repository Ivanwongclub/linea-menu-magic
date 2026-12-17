import {build} from "esbuild";
await build({entryPoints:["deploy/artwork/worker.ts"],bundle:true,platform:"node",format:"esm",outfile:"worker.mjs",
  plugins:[{name:"server-only",setup(b){
    b.onResolve({filter:/integrations\/supabase\/client$/},()=>({path:"unsupported",namespace:"client"}));
    b.onLoad({filter:/.*/,namespace:"client"},()=>({contents:'throw Error("Browser API unavailable");export const supabase=null'}));
  }}]});
