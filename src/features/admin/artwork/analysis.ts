import {measureTrial,projection} from "../../editor/lib/surfaceTrial.ts";
import { Box3, Vector3, type BufferGeometry } from "three";
import type { Font } from "three/examples/jsm/loaders/FontLoader.js";
import { analyseFace, fitLayer, fitsFace, gentleEdge } from "../../editor/lib/faceSafety.ts";
import { newTextLayer } from "../../editor/lib/recipe.ts";
import { MIN_EDGE_MARGIN_MM } from "../../editor/lib/manufacturing.ts";
import { projectedOpenings } from "./conversion.ts";

export const categories=["鈕扣 Buttons","金屬牌及標誌 Plates","吊飾及拉片 Charms","連接扣 Connectors","環扣 Rings","繩扣及珠飾 Cord hardware","裝飾件 Ornaments","其他 Other"];
export function suggest(name:string,holes:number,ratio:number,coverage:number){
  const rules=[/button|鈕|扣子/i,/plate|badge|牌|標誌/i,/pull|zip|拉片|吊飾/i,/connector|連接|bow|蝴蝶/i,/ring|buckle|環扣/i,/cord|bead|繩扣|珠飾/i,/ornament|裝飾/i];
  const matched=rules.findIndex(re=>re.test(name));
  const shape=holes===4 && ratio<1.25?0:holes===1 && ratio>1.6?2:holes===1 && coverage<.55?4:ratio>1.45 && coverage>.82?1:7;
  const index=matched>=0?matched:shape;
  return {category:categories[index],basis:matched>=0?(shape!==7&&shape!==matched?"conflict":"name"):shape===7?"manual":"shape"};
}

export function analyseArtwork(parts:BufferGeometry[],layers:number[],name:string,font:Font){
  const box=new Box3();
  for(const g of parts){g.computeBoundingBox();box.union(g.boundingBox!)}
  const {x,y}=box.getSize(new Vector3());
  let total=0;
  const ends=layers.map(n=>total+=n);
  const front=analyseFace(parts,24,[],ends);
  const holes=projectedOpenings(front);
  const coverage=front.owner.reduce((n,i)=>n+Number(i>=0),0)/(x*y*front.scale**2);
  const suggestion=suggest(name,holes,Math.max(x,y)/Math.min(x,y),coverage);
  const layouts=[];
  for(const face of ["front","back"] as const){
    const map=face==="front"?front:analyseFace(parts,24,[],ends,face);
    const layer=newTextLayer("check",24,"WINC");
    const fit=fitLayer(map,layer,font,MIN_EDGE_MARGIN_MM,1,undefined,true);
    if(fit?.kind==="text" && fit.style.text_size_mm>=1 &&
      (!fit.placement.edge || gentleEdge(fit.placement.edge)) && fitsFace(map,fit,font,MIN_EDGE_MARGIN_MM))
      layouts.push({face,height:+fit.style.text_size_mm.toFixed(2),path:fit.placement.edge?"edge":fit.placement.layout});
  }
  return {...suggestion,holes,layouts,trial:measureTrial(projection(parts,layers),font)};
}
