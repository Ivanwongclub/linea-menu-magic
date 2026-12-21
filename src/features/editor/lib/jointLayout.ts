import {operation,restrictFace,type Rules} from "./processingRules.ts";
import type {LayoutFace} from "./layoutFaces.ts";
import type {Font} from "three/examples/jsm/loaders/FontLoader.js";
import {clearance,boxesFit,fitLayer,fitsFace,overlapsArtwork,placementBoxes,type FaceMap} from "./faceSafety.ts";
import {lineBreak} from "./textLayout.ts";
import {scaleLayers,layerRelief,type LogoLayer,type TextLayer} from "./recipe.ts";

type Boxes=ReturnType<typeof placementBoxes>;
export type Pair={text:TextLayer;logo:LogoLayer};
export function missingGlyphs(font:Font,value:string){
  const glyphs=(font.data as unknown as {glyphs:Record<string,unknown>}).glyphs;
  return [...new Set(Array.from(value).filter(c=>!glyphs[c]))];
}

// Search narrow, slightly curved strips around a row of type. Anchor the
// broadest glyph first, then allow small baseline adjustments. The complete
// word must still pass the unmodified single-owner, margin and hole checks.
function followStrip(map:FaceMap,text:TextLayer,font:Font,margin:number,minimum:number,avoid:Boxes){
  const chars=Array.from(text.content.value);
  if(chars.length>20||chars.some(c=>!c.trim()))return null;
  const base={...text,style:{...text.style,text_size_mm:minimum},placement:{...text.placement,
    layout:"straight" as const,rotation_deg:0,baseline_offset_mm:0,edge:undefined,twoRows:undefined,centre_mm:{x:0,y:0}}};
  const boxes=placementBoxes(base,font);
  if(!boxes.length||boxes.length!==chars.length)return null;
  const {cells,owner,scale,size:n}=map,mid=(n-1)/2,target=text.placement.targetPart;
  const anchor=boxes.reduce((a,b)=>Math.min(a.w,a.h)>=Math.min(b.w,b.h)?a:b);
  const cutoff=scale*(margin+Math.min(anchor.w,anchor.h)/Math.sqrt(8));
  const peaks:number[]=[];
  cells.forEach((d,k)=>{if(d>cutoff&&(target===undefined||owner[k]===target)&&
    d>=cells[k-1]&&d>=cells[k+1]&&d>=cells[k-n]&&d>=cells[k+n])peaks.push(k)});
  peaks.sort((a,b)=>cells[b]-cells[a]);
  const centres=peaks.slice(0,160);
  const glyphs=chars.map(value=>({...base,content:{...base.content,value}}));
  const singles=glyphs.map(g=>placementBoxes(g,font)[0]);
  const offsets=boxes.map((b,i)=>b.x-singles[i].x);
  const ai=boxes.indexOf(anchor);

  for(let step=0;step<=60;step++){
    const angle=(step%2?1:-1)*Math.ceil(step/2)*Math.PI/60,c=Math.cos(angle),s=Math.sin(angle);
    for(const k of centres){
      const x=(k%n-mid)/scale-anchor.x*c+anchor.y*s,y=(Math.floor(k/n)-mid)/scale-anchor.x*s-anchor.y*c;
      const edge=Array.from({length:chars.length},(_,i)=>({x:offsets[i],y:0,angle:0}));
      const used:Boxes=[];
      let ok=true;
      for(let j=0;j<chars.length;j++){
        const i=(ai+j)%chars.length,b=boxes[i];
        let found=false;
        for(const dy of [0,1,-1,2,-2,3,-3]){
          if(i===ai&&dy)break;
          const lift=dy/scale;
          if(Math.abs(lift)>minimum*.2)continue;
          const box={...b,x:x+b.x*c-(b.y+lift)*s,y:y+b.x*s+(b.y+lift)*c,angle};
          const at=Math.round(mid+box.y*scale)*n+Math.round(mid+box.x*scale);
          if(owner[at]!==owner[k]||cells[at]<=margin*scale||overlapsArtwork([box],avoid)||overlapsArtwork([box],used))continue;

          if(!boxesFit(map,[box],margin,owner[k]))continue;
          used.push(box);edge[i].y=lift;found=true;break;
        }
        if(!found){ok=false;break}
      }
      if(!ok)continue;
      const candidate={...base,placement:{...base.placement,edge,rotation_deg:-angle*180/Math.PI,centre_mm:{x,y}}};
      if(fitsFace(map,candidate,font,margin,target))return candidate;
    }
  }
  return null;
}

// Logo and type retain independent CMS masks, target parts and processes.
// Only try the front, where both renderers support placement.
export function fitPair(tm:FaceMap,lm:FaceMap,text:TextLayer,logo:LogoLayer,font:Font,
  margin:number,minimum:number,avoid:Boxes=[],seed?:TextLayer):Pair|null{
  if(!text.content.value.trim()||missingGlyphs(font,text.content.value).length||!text.visible||!logo.visible)return null;
  const raised=layerRelief(text).type==="emboss";
  const t={...text,placement:{...text.placement,face:"front" as const,layout:"straight" as const,edge:undefined,
    twoRows:undefined,surfaceFit:raised,conform:raised||text.placement.conform}};
  const l={...logo,placement:{...logo.placement,face:"front" as const}};
  const place=(word:TextLayer)=>{
    if(word.style.text_size_mm<minimum||!fitsFace(tm,word,font,margin,t.placement.targetPart))return null;
    const ink=placementBoxes(word,font);
    if(overlapsArtwork(ink,avoid))return null;
    const block=[...avoid,...ink];
    const mark=fitLayer(lm,l,undefined,margin,minimum,l.placement.targetPart,true,undefined,undefined,block);
    if(mark?.kind!=="logo"||!fitsFace(lm,mark,undefined,margin,l.placement.targetPart)||overlapsArtwork(placementBoxes(mark),block))return null;
    return {text:word,logo:mark};
  };
  if(seed){const pair=place(seed);if(pair)return pair}
  const stamp=fitLayer(lm,l,undefined,margin,minimum,l.placement.targetPart,true,undefined,undefined,avoid);
  if(!stamp)return null;
  for(const twoRows of lineBreak(Array.from(t.content.value))?[false,true]:[false]){
    const fit=fitLayer(tm,{...t,placement:{...t.placement,twoRows}},font,margin,minimum,t.placement.targetPart,true);
    if(fit?.kind==="text"){
      const pair=place(fit);
      if(pair)return pair;
    }
  }
  // Reserve the logo first, then solve the text against the remaining pixels.
  const block=[...avoid,...placementBoxes(stamp)];
  const strip=followStrip(tm,t,font,margin,minimum,block)??followStrip(tm,t,font,margin,minimum,avoid);
  return strip?place(strip):null;
}

// Use a fresh clearance field for every physical size. A suggestion does not
// change the current recipe or authorize manufacturing at that size.
export function pairAtSize(base:FaceMap,rules:Rules,text:TextLayer,logo:LogoLayer,font:Font,
  extent:number,size:number,seed?:TextLayer){
  if(!(extent>0&&size>=extent&&size<=500))return null;
  const [t,l]=scaleLayers([text,logo],size/extent);
  if(t.kind!=="text"||l.kind!=="logo")return null;
  const resized={...base,scale:base.scale*extent/size};
  const tm=restrictFace(clearance(resized,layerRelief(t).type==="emboss"),rules,operation(t));
  const lm=restrictFace(clearance(resized,false),rules,operation(l));
  return fitPair(tm,lm,t,l,font,rules.margin,rules.minText??1,[],seed);
}
export function pairSizes(extent:number){
  return [...new Set([extent,...[1.04,1.08,1.16,1.25,1.32,1.5,5/3,2,2.5,3,4].map(r=>Math.ceil(extent*r-1e-7))])].filter(n=>n<=500);
}

// Separate faces require explicit consent. Only offer opposing or side
// projections, never a slight tilt that might overlap the front logo.
export function splitPair(get:(face:LayoutFace)=>FaceMap,rules:Rules,text:TextLayer,logo:LogoLayer,font:Font):Pair|null{
  if(!text.visible||!logo.visible||layerRelief(text).type!=="emboss"||
    !text.content.value.trim()||missingGlyphs(font,text.content.value).length)return null;
  const {margin,minText=1}=rules;
  const lm=restrictFace(get("front"),rules,operation(logo));
  const l={...logo,placement:{...logo.placement,face:"front" as const}};
  const mark=fitLayer(lm,l,undefined,margin,minText,l.placement.targetPart,true);
  if(mark?.kind!=="logo"||!fitsFace(lm,mark,undefined,margin,l.placement.targetPart))return null;
  for(const face of ["back","left","right"] as const){
    if(!rules.areas.some(a=>a.face===face&&a.mode==="allow"&&a.engrave))continue;
    const tm=restrictFace(clearance(get(face),true),rules,"engrave",face);
    for(const twoRows of [false,true]){
      const t={...text,placement:{...text.placement,face,twoRows,layout:"straight" as const,edge:undefined,conform:true,surfaceFit:true}};
      const word=fitLayer(tm,t,font,margin,minText,t.placement.targetPart,true);
      if(word?.kind==="text"&&fitsFace(tm,word,font,margin,t.placement.targetPart))return {text:word,logo:mark};
    }
  }
  return null;
}
