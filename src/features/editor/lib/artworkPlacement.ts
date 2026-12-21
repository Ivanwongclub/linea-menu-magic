import type { BufferGeometry } from "three";
import { analyseFace, type FaceMap } from "./faceSafety.ts";
import { restrictFace, type Rules, type Operation } from "./processingRules.ts";

// The display loader centres the largest dimension in a 24-unit frame.
// Layer identity follows the source triangles, not the network chunk boundaries.
export function displayFace(parts: BufferGeometry[], layers: number[], view?:import("./layoutFaces.ts").LayoutFace) {
  let total = 0;
  const ends = layers.map(n => total += n);
  if (parts.reduce((n,p)=>n+(p.index?.count ?? p.attributes.position.count),0)!==3*total) throw Error("Invalid layers");
  return analyseFace(parts,24,[],ends,view);
}

export function usableFace(base: FaceMap, rules: Rules, op: Operation, size: number) {
  const map = restrictFace(base,rules,op);
  return { ...map, scale: base.scale*24/size };
}

export type Point = {x:number;y:number};
export type Ink = {w:number;h:number};
export type Mark = Point & Ink & {angle:number};
export type Layout = {marks:Mark[];owner:number;origin:Point};
export type PathKind = "auto"|"straight"|"curve";

// Centre, baseline and bounds are all expressed in projection pixels, y up.
// A single source part must own the complete footprint, including the gaps
// between letters. Use a conservative raster cover of rotated ink rectangles.
export function fitsMarks(map:FaceMap, marks:Mark[], margin:number, target?:number) {
  const {size:n,scale,cells,owner}=map;
  let part=target;
  let prev:Mark|undefined;
  const safe=(x:number,y:number)=>{
    const i=Math.round(y)*n+Math.round(x);
    part??=owner[i];
    return x>=0&&x<n-1&&y>=0&&y<n-1&&part>=0&&part===owner[i]&&cells[i]>margin*scale+.71;
  };
  for (const m of marks) {
    if(!safe(m.x,m.y))return -1;
    if(prev){
      const steps=Math.ceil(Math.hypot(prev.x-m.x,prev.y-m.y)*2);
      for(let i=1;i<steps;i++)if(!safe(prev.x+(m.x-prev.x)*i/steps,prev.y+(m.y-prev.y)*i/steps))return -1;
    }
    prev=m;
    const c=Math.cos(m.angle),s=Math.sin(m.angle),w=m.w/2+.71,h=m.h/2+.71;
    const dx=Math.abs(c)*w+Math.abs(s)*h,dy=Math.abs(c)*h+Math.abs(s)*w;
    if(m.x<dx||m.y<dy||m.x+dx>=n-1||m.y+dy>=n-1)return -1;
    for(let y=Math.ceil(m.y-dy);y<=m.y+dy;y++)for(let x=Math.ceil(m.x-dx);x<=m.x+dx;x++){
      if(Math.abs((x-m.x)*c+(y-m.y)*s)<=w&&Math.abs((y-m.y)*c-(x-m.x)*s)<=h&&!safe(x,y))return -1;
    }
  }
  return part??-1;
}

export function translate(map:FaceMap, layout:Layout, origin:Point, margin:number) {
  const marks=layout.marks.map(m=>({...m,x:m.x+origin.x-layout.origin.x,y:m.y+origin.y-layout.origin.y}));
  return fitsMarks(map,marks,margin,layout.owner)<0?null:{...layout,marks,origin};
}

// Search candidate baselines using the actual clearance field. Curvature
// is signed and proportional to the measured line length, not a SKU preset.
export function fitPath(map:FaceMap, ink:Ink[], margin:number, kind:PathKind="auto", target?:number):Layout|null {
  if(!ink.length||ink.some(m=>!(m.w>0&&m.h>0&&Number.isFinite(m.w+m.h))))return null;
  const n=map.size,mid=(n-1)/2;
  const gap=Math.max(...ink.map(m=>m.h))*.14;
  const length=ink.reduce((a,b)=>a+b.w+gap,-gap);
  if(length>n*2)return null;
  const points:Point[]=[];
  for(let y=2;y<n;y+=4)for(let x=2;x<n;x+=4){
    const k=y*n+x;
    if(map.cells[k]>margin*map.scale+.71&&(target===undefined||target===map.owner[k]))points.push({x,y});
  }
  const score=({x,y}:Point)=>map.cells[y*n+x]-.28*Math.hypot(x-mid,y-mid);
  points.sort((a,b)=>score(b)-score(a));
  const bends=kind==="straight"||ink.length===1?[0]:kind==="curve"?[1.5,-1.5,2.6,-2.6]:[0,1.5,-1.5,2.6,-2.6];
  const patterns:Mark[][]=[];
  for(const bend of bends)for(const angle of ink.length===1?[0]:[0,Math.PI/2,Math.PI/4,-Math.PI/4]){
    let offset=-length/2;
    const radius=length/bend;
    if(bend&&Math.abs(radius)<gap/.14)continue;
    const marks=ink.map(m=>{
      const t=offset+m.w/2;
      offset+=m.w+gap;
      const a=t/radius;
      const x=bend?radius*Math.sin(a):t,y=bend?radius*(1-Math.cos(a)):0;
      return {...m,x:x*Math.cos(angle)-y*Math.sin(angle),y:x*Math.sin(angle)+y*Math.cos(angle),angle:angle+a};
    });
    patterns.push(marks);
  }
  for(const origin of points){
    for(const pattern of patterns){
      const first=pattern[0],last=pattern[pattern.length-1];
      const possible=(p:Mark)=>{
        const x=Math.round(origin.x+p.x),y=Math.round(origin.y+p.y);
        return x>0&&y>0&&x<n&&y<n&&map.cells[y*n+x]>margin*map.scale+Math.min(p.w,p.h)*.33;
      };
      if(!possible(first)||!possible(last))continue;
      const marks=pattern.map(m=>({...m,x:m.x+origin.x,y:m.y+origin.y}));
      const owner=fitsMarks(map,marks,margin,target);
      if(owner>=0)return {marks,owner,origin};
    }
  }
  return null;
}
