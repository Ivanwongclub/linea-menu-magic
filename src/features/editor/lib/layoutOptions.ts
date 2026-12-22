import type { Font } from "three/examples/jsm/loaders/FontLoader.js";
import { boxesFit, clearance, fitsFace, placementBoxes, overlapsArtwork, type FaceMap } from "./faceSafety.ts";
import { missingGlyphs } from "./jointLayout.ts";
import { processFaces, type LayoutFace } from "./layoutFaces.ts";
import { disjoint } from "./multiLayout.ts";
import { allowed, operation, restrictFace, type Rules } from "./processingRules.ts";
import { layerRelief, scaleLayers, type Layer } from "./recipe.ts";
import { lineBreak } from "./textLayout.ts";

type Fonts = Record<string,Font>;
type Project = (face:LayoutFace)=>FaceMap;
const side = (l:Layer)=>l.placement.face??"front";
export type LayoutOption = {size:number; pair:Layer[]};
export function upright(l:Layer) {
  return !l.placement.edge && l.placement.layout!=="circle" && l.placement.rotation_deg%360===0;
}

// Sample the most interior point of each small tile. This avoids sorting every
// pixel on broad faces. Every proposal still needs the complete footprint check.
function anchors(map:FaceMap,margin:number,target?:number) {
  const {size:n,cells,owner,scale}=map,mid=(n-1)/2;
  const peaks:number[]=[];
  for(let y=0;y<n;y+=6)for(let x=0;x<n;x+=6){
    let best=-1;
    for(let j=y;j<Math.min(y+6,n);j++)for(let i=x;i<Math.min(x+6,n);i++){
      const k=j*n+i;
      if(cells[k]>margin*scale && (target===undefined||owner[k]===target) && (best<0||cells[k]>cells[best]))best=k;
    }
    if(best>=0)peaks.push(best);
  }
  return peaks.sort((a,b)=>cells[b]-cells[a]).map(k=>({x:(k%n-mid)/scale,y:(Math.floor(k/n)-mid)/scale}));
}

export function orientedFit(map:FaceMap,l:Layer,font:Font|undefined,margin:number,minimum:number,
  avoid:ReturnType<typeof placementBoxes>,angles:number[],logoFloor:number,target=l.placement.targetPart):Layer|null {
  const points=anchors(map,margin,target);
  if(!points.length)return null;
  const top=l.kind==="text"?Math.max(minimum,l.style.text_size_mm):l.content.width_mm;
  const floor=l.kind==="text"?minimum:Math.min(logoFloor,top);
  const rows=l.kind==="text" && lineBreak(Array.from(l.content.value))?[false,true]:[false];
  for(const fraction of [1,.8,.6,.4,.2,0]){
    const span=l.kind==="logo" && floor>0 ? floor*Math.pow(top/floor,fraction) : floor+(top-floor)*fraction;
    for(const rotation_deg of angles)for(const twoRows of rows){
      const placement={...l.placement,edge:undefined,twoRows,rotation_deg,centre_mm:{x:0,y:0},baseline_offset_mm:0};
      const test:Layer=l.kind==="text"?
        {...l,placement:{...placement,layout:"straight"},style:{...l.style,text_size_mm:span}}:
        {...l,placement:{...placement,layout:"free"},content:{...l.content,width_mm:span}};
      const boxes=placementBoxes(test,font);
      if(!boxes.length)continue;
      const cx=boxes.reduce((a,b)=>a+b.x,0)/boxes.length,cy=boxes.reduce((a,b)=>a+b.y,0)/boxes.length;
      for(const p of points){
        const x=p.x-cx,y=p.y-cy;
        if(!boxesFit(map,boxes,margin,target,x,y))continue;
        const fit={...test,placement:{...test.placement,centre_mm:{x,y}}};
        if(!overlapsArtwork(placementBoxes(fit,font),avoid)&&fitsFace(map,fit,font,margin,target))return fit;
      }
    }
    if(top===floor)break;
  }
  return null;
}

// Yield between projections so the UI can cancel a search or discard stale results.
export function* pairOptions(get:Project,rules:Rules,layers:Layer[],fonts:Fonts,extent:number,size:number,keepAngle=false) {
  const text=layers.find(l=>l.kind==="text"),logo=layers.find(l=>l.kind==="logo");
  if(!text||!logo||layers.length!==2||layers.some(l=>!l.visible||l.layoutGroup?.pinned)||
    !(size>=extent&&extent>0&&size<=500))return [];
  const font=fonts[text.content.font.key];
  if(!font||!text.content.value.trim()||missingGlyphs(font,text.content.value).length)return [];
  const [word,mark]=scaleLayers([text,logo],size/extent);
  const labels:Layer[]=[],marks:Layer[]=[],pairs:Layer[][]=[];
  const margin=rules.margin,minimum=rules.minText??1;
  const preferred=side(text);
  for(const face of [...processFaces].sort((a,b)=>Number(b===preferred)-Number(a===preferred))){
    yield face;
    const fit=(l:Layer,avoid:ReturnType<typeof placementBoxes>=[])=>{
      const op=operation(l);
      if(!rules.areas.some(a=>a.mode==="allow"&&(a.face??"front")===face&&allowed(a,op)))return null;
      const raised=l.kind==="text"&&layerRelief(l).type==="emboss";
      const raw=get(face);
      const map=restrictFace(clearance({...raw,scale:raw.scale*extent/size},raised),rules,op,face,raised);
      const probe={...l,placement:{...l.placement,face,conform:true,surfaceFit:true}};
      const find=(angles:number[])=>orientedFit(map,probe,font,margin,minimum,avoid,angles,Math.max(.1,map.size/map.scale*.025));
      return l.kind==="logo"?find([keepAngle?l.placement.rotation_deg:0]):find([0])??find([15,-15,30,-30,45,-45,60,-60,75,-75,90]);
    };
    const a=fit(word),b=fit(mark);
    if(a)labels.push(a);
    if(b)marks.push(b);
    if(a&&b){
      const other=disjoint([a,b],fonts)?b:fit(mark,placementBoxes(a,font));
      if(other)pairs.push([a,other]);
    }
  }
  for(const a of labels)for(const b of marks)if(side(a)!==side(b))pairs.push([a,b]);
  const score=([a,b]:Layer[])=>Number(upright(a))*100+Number(side(a)===side(b))*12+
    Number(side(a)===preferred)*6+Number(side(b)===side(logo))*3+
    (a.kind==="text"?a.style.text_size_mm/size:0)+(b.kind==="logo"?b.content.width_mm/size:0);
  return pairs.sort((a,b)=>score(b)-score(a)).slice(0,3);
}
