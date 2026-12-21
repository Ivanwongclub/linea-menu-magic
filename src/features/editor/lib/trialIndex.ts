import {z} from "zod";
import type {DisplayModel} from "./displayGeometry";
import baseline from "./artworkTrials.json" with {type:"json"};

const mm=z.number().finite().min(0).max(500);
export const metric=z.object({engine:z.literal(1),extent:mm.min(1),size:mm,face:z.string(),logo:mm,combined:z.boolean()}).required().extend({
  multiFaces:z.string().regex(/^(front|back|left|right|top|bottom)\/(front|back|left|right|top|bottom)$/).nullish().transform(value=>value??undefined),
  pairSize:mm.nullish().transform(value=>value??0)});
const published=metric.extend({revision:z.number().int().nonnegative()});
export type PublishedTrial=Required<z.infer<typeof published>>;

// Legacy content keys are immutable. Only use the measured baseline after
// a successful index read confirms there is no live override.
export function attachTrials(models:DisplayModel[],index:unknown){
  const clean=models.map(m=>({...m,trial:undefined}));
  if(!index || typeof index!=="object" || Array.isArray(index))return clean;
  const rows=index as Record<string,unknown>;
  const initial:Record<string,unknown>=baseline;
  return clean.map(model=>{
    if(Object.prototype.hasOwnProperty.call(rows,model.key)){
      const parsed=published.safeParse(rows[model.key]);
      return {...model,trial:parsed.success?parsed.data as PublishedTrial:undefined};
    }
    if(model.cards)return model;
    const seed=metric.safeParse(initial[model.key]);
    return seed.success?{...model,trial:{...seed.data as Required<typeof seed.data>,revision:0}}:model;
  });
}

export function matchesTrial(model:DisplayModel,intent:string){
  if(!intent)return true;
  const row=model.trial;
  if(!row)return intent==="pending";
  if(intent==="logo")return row.logo===row.extent;
  if(intent==="adjust")return row.size!==row.extent;
  if(intent==="joint")return row.combined||!!row.multiFaces;
  if(intent==="combined")return row.combined;
  return row.size===row.extent && (intent==="text" || (intent==="front" && row.face==="front"));
}
