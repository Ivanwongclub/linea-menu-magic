import test from "node:test";
import assert from "node:assert/strict";
import { emptyRecipe, newZone } from "../../../src/features/editor/lib/recipe.ts";
import { capturePartStyle, applyPartStyleClip } from "../../../src/features/editor/lib/scopedColour.ts";
import { applyDiscrete, startHistory, undoHistory } from "../../../src/features/editor/lib/recipeHistory.ts";
import profiles from "../../../docs/project/WINC-10.json" with { type: "json" };

const base = {...emptyRecipe(),artwork_key:"abcde123456789ab",finish_id:"WINC-ROSE-GOLD"};
const gradient={from:"#114455",to:"#AAAAFF",angle:38,midpoint:42,brightness:{colour:"#AAAAFF",from:-7,to:12}};

test("all ten finishes copy without baking the rendered highlight into a colour",()=>{
  for(const id of Object.keys(profiles.finishes)) {
    const recipe={...base,part_finishes:{0:id},base_colour_hex:"#FF0000",part_colours:{1:"#334455"}};
    const clip=capturePartStyle(recipe,0,"source","#DDDDDD");
    const result=applyPartStyleClip(recipe,clip,[1]);
    assert.equal(result.part_finishes[1],id);
    assert.equal(result.part_colours,undefined);
    assert.deepEqual(result.zones,recipe.zones);
  }
});

test("sampling a gradient on a finish is atomic for multiple targets, skips the source and locks",()=>{
  const r={...base,part_finishes:{0:"WINC-MATT-BLACK"},part_gradients:{0:gradient},colour_locks:["part:3"]};
  const clip=capturePartStyle(r,0,"source",null);
  assert.notEqual(clip.gradient.brightness,gradient.brightness);
  const h=applyDiscrete(startHistory(r),draft=>applyPartStyleClip(draft,clip,[0,1,2,3]));
  assert.deepEqual(h.recipe.part_gradients,{0:gradient,1:gradient,2:gradient});
  assert.deepEqual(h.recipe.part_finishes,{0:"WINC-MATT-BLACK",1:"WINC-MATT-BLACK",2:"WINC-MATT-BLACK"});
  assert.deepEqual(undoHistory(h).recipe,r);
});

test("single-part material coefficients survive transfer and unrelated zones remain intact",()=>{
  const appearance={mode:"plated",finish_id:null,custom:null,source_finish_id:"WINC-ROSE-GOLD",source_finish_mode:"plated",
    roughness_override:.28,metalness_override:.7,clearcoat_override:.35,clearcoat_roughness_override:.15,ior_override:1.6,opacity_override:.8};
  const r={...base,zones:[{...newZone("z","test","groups"),groups:[0],appearance},newZone("p","keep","plane")]};
  const out=applyPartStyleClip(r,capturePartStyle(r,0,"source",null),[1]);
  assert.deepEqual(out.zones[2].appearance,appearance);
  assert.deepEqual(out.zones.slice(0,2),r.zones);
});
