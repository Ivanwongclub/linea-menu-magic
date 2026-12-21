import type {BufferGeometry} from "three";
import {loadBundledFont} from "../../editor/lib/fonts";
import {projection,measureTrial} from "../../editor/lib/surfaceTrial";
import type {Analysis} from "./catalogue";

export function artworkAnalysis(parts:BufferGeometry[],layers:number[]):Analysis{
  const get=projection(parts,layers);
  return {map:get("front"),extent:24,fixture:null,get,
    async measure(rules){
      const font=await loadBundledFont("poppins-semibold");
      return measureTrial(get,font,rules);
    }};
}
