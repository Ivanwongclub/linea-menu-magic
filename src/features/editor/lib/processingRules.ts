import {fitFaces, type LayoutFace} from "./layoutFaces.ts";
import { z } from "zod";
import type { FaceMap } from "./faceSafety.ts";
import { layerRelief, type Layer } from "./recipe.ts";

const fraction = z.number().finite().min(0).max(1);
const area = z.object({
  multiProcess:z.boolean().optional(),
  face: z.enum(fitFaces as [LayoutFace,...LayoutFace[]]).optional(),
  part: z.number().int().nonnegative().safe().optional(),
  x: fraction, y: fraction, w: fraction.positive(), h: fraction.positive(),
  shape: z.enum(["rect","ellipse","polygon"]),
  points:z.array(z.array(fraction).length(2).transform(v=>v as [number,number])).min(3).max(64).optional(),
  mode: z.enum(["allow","deny"]),
  engrave: z.boolean(), print: z.boolean(), logo: z.boolean(),
}).refine(a => a.x+a.w <= 1.00001 && a.y+a.h <= 1.00001 &&
  (a.shape!=="polygon" || (!!a.points && a.points.every(([x,y])=>x>=a.x && y>=a.y && x<=a.x+a.w+1e-8 && y<=a.y+a.h+1e-8)
    && simplePolygon(a.points))));

type Vertex=[number,number];
function simplePolygon(p:Vertex[]) {
  const turn=([x,y]:Vertex,[u,v]:Vertex,[a,b]:Vertex)=>(u-x)*(b-y)-(v-y)*(a-x);
  let area=0;
  for(let i=0;i<p.length;i++){
    const a=p[i],b=p[(i+1)%p.length];
    area+=a[0]*b[1]-a[1]*b[0];
    if(Math.hypot(a[0]-b[0],a[1]-b[1])<.001)return false;
    for(let j=i+2;j<p.length;j++){
      if(!i&&j===p.length-1)continue;
      const c=p[j],d=p[(j+1)%p.length];
      if([0,1].some(k=>Math.max(a[k],b[k])<Math.min(c[k],d[k])||Math.min(a[k],b[k])>Math.max(c[k],d[k])))continue;
      if(turn(a,b,c)*turn(a,b,d)<=0&&turn(c,d,a)*turn(c,d,b)<=0)return false;
    }
  }
  return Math.abs(area)>.0001;
}

function inside(points:Vertex[],x:number,y:number){
  let hit=false;
  for(let i=0,j=points.length-1;i<points.length;j=i++){
    const [a,b]=points[i],[c,d]=points[j];
    if((b>y)!==(d>y)&&x<a+(y-b)*(c-a)/(d-b))hit=!hit;
  }
  return hit;
}
export const rulesSchema = z.object({
  version: z.union([z.literal(1),z.literal(2)]),
  margin: z.number().min(0.5).max(20),
  minText: z.number().finite().min(.1).max(50).optional(),
  sizeMm: z.number().finite().min(1).max(500).optional(),
  areas: z.array(area).max(64),
});
export type Rules = z.infer<typeof rulesSchema>;
export type Area = Rules["areas"][number];
export type Operation = "engrave" | "print" | "engraveLogo" | "printLogo";

export function operation(layer: Layer): Operation {
  const print = layerRelief(layer).type === "printed";
  return layer.kind === "logo" ? (print ? "printLogo" : "engraveLogo") : (print ? "print" : "engrave");
}

export function template(kind: "full" | "centre" | "band"): Rules {
  const box = kind === "full" ? [0,0,1,1] : kind === "centre" ? [.12,.12,.76,.76] : [.08,.36,.84,.28];
  const [x,y,w,h] = box;
  return { version:1, margin:.5, areas:[{ x,y,w,h, shape:kind === "centre" ? "ellipse" : "rect",
    mode:"allow", engrave:true, print:true, logo:true }] };
}

// Normalised per-face view, top left origin. At least one single area must grant
// both the requested process and content. Denials always take precedence.
export function allowed(area: Area, op: Operation) {
  return (op.startsWith("print") ? area.print : area.engrave) && (!op.endsWith("Logo") || area.logo);
}

export function restrictFace(map: FaceMap, rules: Rules, op: Operation, view:LayoutFace="front",raisedText=true): FaceMap {
  const n = map.size;
  const cells = new Uint16Array(n*n);
  for (const a of rules.areas) {
    if ((a.face??"front")!==view || (view!=="front" && (op!=="engrave"||!raisedText) && !a.multiProcess && a.mode!=="deny")) continue;
    if (a.mode === "allow" && !allowed(a,op)) continue;
    for (let row = Math.floor(n*a.y); row < Math.min(n,Math.ceil(n*(a.y+a.h))); row++) {
      const dy = ((row+.5)/n-a.y)/a.h*2-1;
      for (let col = Math.floor(n*a.x); col < Math.min(n,Math.ceil(n*(a.x+a.w))); col++) {
        const dx = ((col+.5)/n-a.x)/a.w*2-1;
        if(a.shape==="polygon" && !inside(a.points!, (col+.5)/n,(row+.5)/n))continue;
        if (a.shape === "ellipse" ? dx*dx+dy*dy>1 : Math.max(Math.abs(dx),Math.abs(dy))>1) continue;
        const k = (n-1-row)*n+col;
        if (a.part!==undefined && map.owner[k]!==a.part) continue;
        if (a.mode === "deny") cells[k] = 65535;
        else if (cells[k] !== 65535) cells[k] = map.cells[k];
      }
    }
  }
  for (let k=0;k<cells.length;k++) if (cells[k]===65535) cells[k]=0;
  // Preserve the geometry clearance and extend it to authored boundaries.
  for (const d of [1,-1]) for (let i=n+1;i<cells.length-n-1;i++) {
    const k = d>0 ? i : cells.length-1-i;
    if (cells[k]) cells[k] = Math.min(cells[k],1+Math.min(cells[k-d],cells[k-n*d],cells[k-n*d-d],cells[k-n*d+d]));
  }
  return { ...map, cells };
}

// Generate an editable draft only. Compare the centre strip and oval against
// the actual usable face, leaving perforated and irregular shapes unrestricted.
export function recommendTemplate(map:FaceMap) {
  const n=map.size;
  let left=n, right=0, top=n, bottom=0, count=0, central=0;
  map.cells.forEach((v,k)=>{
    if(v<=map.scale*.5)return;
    const x=k%n,y=Math.floor(k/n);
    left=Math.min(left,x);right=Math.max(right,x);
    top=Math.min(top,y);bottom=Math.max(bottom,y);count++;
    if(Math.abs(x-n/2)<n*.08&&Math.abs(y-n/2)<n*.08)central++;
  });
  if(!count)throw Error("empty");
  const w=right-left+1,h=bottom-top+1;
  if(central<n*n*.02)return "full";
  const fill=count/(w*h);
  if(w>h*1.6 && fill>.88)return "band";
  if(fill>.7&&fill<.84&&w/h>.65&&w/h<1.5)return "centre";
  return "full";
}


// Unconfigured display models retain exploratory views. A saved rule without
// a face always means front only, including all pre-existing releases.
export const previewRules:Rules={version:1,minText:1,margin:.5,
  areas:fitFaces.map(face=>({...template("full").areas[0],face,multiProcess:true}))};


// A v1-only browser must reject scoped permissions rather than interpreting
// an unknown side or part as a global front grant.
export function storedRules(rules:Rules):Rules{
  const parsed=rulesSchema.parse(rules);
  if(parsed.areas.some(a=>a.part!==undefined || (a.face??"front")!=="front"))parsed.version=2;
  return parsed;
}
