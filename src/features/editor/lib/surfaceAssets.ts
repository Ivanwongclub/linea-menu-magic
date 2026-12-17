import type { DisplayModel } from "./displayGeometry";
const cards = new Map<string,string[]>();
export function registerCards(models:DisplayModel[]){
  for(const model of models) if(model.cards) cards.set(model.id,model.cards);
}
export function cardHash(id:string, code:string){
  return cards.get(id)?.[Number(code)-1];
}
export async function surfaceResponse(hash:string,signal:AbortSignal){
  if(!/^[0-9a-f]{64}$/.test(hash)) throw Error("Invalid surface");
  const {supabase}=await import("@/integrations/supabase/client");
  const {data,error}=await supabase.storage.from("editor-surfaces").download(hash,{}, {signal});
  if(error)throw error;
  return new Response(data);
}
