import { enclosedInk } from "./inkVisibility.ts";
import type { LayoutFace } from "./layoutFaces.ts";
import type { BufferGeometry } from "three";
import type { Font } from "three/examples/jsm/loaders/FontLoader.js";
import { project, PROJECTION_SIZE as N } from "./materials/productRelief.ts";
import { glyphOutlines } from "./glyphOutlines.ts";
import { isLogoLayer, logoHeightMm, type Layer } from "./recipe.ts";
import { layoutText, lineBreak, type TypefaceMetrics } from "./textLayout.ts";
import { MIN_EDGE_MARGIN_MM } from "./manufacturing.ts";

export interface KeepOut { x: number; y: number; radius: number }
const mid = (N - 1) / 2;

// Front projection in the same centred mm frame as the branding meshes.
// A preview constraint, not a substitute for factory tolerances or approved masks.
export function analyseFace(parts: BufferGeometry[], extent: number, exclusions: KeepOut[] = [], layerEnds?: number[], view?:LayoutFace) {
  if (!Number.isFinite(extent) || extent <= 0) throw new Error("Invalid face scale");
  const scale = (N - 4) / extent;
  const owner = new Int32Array(N * N).fill(-1);
  const [depth] = project(parts, 2, scale, owner, layerEnds,view);
  for (const hole of exclusions) {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      if ((x - mid - hole.x * scale) ** 2 + (y - mid - hole.y * scale) ** 2 <= (hole.radius * scale) ** 2) {
        owner[y * N + x] = -1;
      }
    }
  }
  return clearance({owner,depth,scale},false);
}

type Projection = {owner:Int32Array;depth:Float32Array;scale:number};

// Only the conforming raised-text renderer can bridge fine surface texture.
// A step must return to its starting height on the same continuous part.
export function clearance({owner,depth,scale}:Projection, curved:boolean) {
  function rib(k:number, step:number){
    const limit = Math.min(.30*scale,5);
    if(Math.abs(depth[k]-depth[k+step])>limit)return false;
    for(const dir of [1,-1]){
      const start = dir===1?k:k+step;
      let lo=depth[start],hi=lo;
      for(let i=1;i<=12;i++){
        const j=start+i*step*dir;
        if(owner[j]!==owner[k] || (Math.abs(step)===1 && Math.abs(j%N-start%N)>12))break;
        lo=Math.min(lo,depth[j]);hi=Math.max(hi,depth[j]);
        if(hi-lo>limit)break;
        if(i>=2 && Math.abs(depth[j]-depth[start])<Math.min(1.65,.85*Math.abs(depth[k]-depth[k+step])))return true;
      }
    }
    return false;
  }
  // Permit a shallow local ridge only where the surrounding surface stays
  // continuous. Never interpolate across missing samples, seams or deep cuts.
  function shallow(k:number,step:number){
    const a=k-2*step,b=k+3*step;
    if(a<0||b<0||a>=owner.length||b>=owner.length)return false;
    let lo=Infinity,hi=-Infinity;
    for(let t=-2;t<=3;t++){
      const j=k+t*step;
      if(owner[j]!==owner[k])return false;
      lo=Math.min(lo,depth[j]);hi=Math.max(hi,depth[j]);
    }
    return hi-lo<=Math.min(2.5,scale*.16) && Math.abs(depth[b]-depth[a])<1;
  }
  // Erode across boundaries, part seams, depth steps and steep slopes.
  // Distances use a conservative square neighbourhood in projected mm.
  const cells = new Uint16Array(N * N);
  for (let y = 1; y < N - 1; y++) for (let x = 1; x < N - 1; x++) {
    const k = y * N + x;
    if (owner[k] < 0) continue;
    cells[k] = N;
    for (const j of [k - N, k + N, k - 1, k + 1]) {
      if (owner[k] !== owner[j] || (Math.abs(depth[k] - depth[j]) > 1 && !shallow(k,j-k) && !(curved && rib(k,j-k)))) cells[k] = 0;
    }
  }
  for (const d of [1, -1]) {
    for (let i = N + 1; i < cells.length - N - 1; i++) {
      const k = d > 0 ? i : cells.length - i - 1;
      if (cells[k]) cells[k] = Math.min(cells[k], 1 + Math.min(cells[k-d], cells[k-N*d], cells[k-N*d-d], cells[k-N*d+d]));
    }
  }
  return { cells, scale, owner, depth, size: N };
}

export type FaceMap = ReturnType<typeof analyseFace>;
export type FaceCheck = (layer: Layer) => boolean | null;

export function placementBoxes(layer: Layer, font?: Font) {
  if (isLogoLayer(layer)) return [{ ...layer.placement.centre_mm, angle: -layer.placement.rotation_deg * Math.PI / 180,
    w: layer.content.width_mm, h: logoHeightMm(layer) }];
  if (!font) return [];
  return layoutText(font.data as unknown as TypefaceMetrics, layer).flatMap(g => {
    if (!g.char.trim()) return [];
    const points = glyphOutlines(font, g.char, layer.style.text_size_mm).flatMap(o => o.outer);
    if (!points.length) return [];
    const xs = points.map(p => p.x), ys = points.map(p => p.y);
    const left = Math.min(...xs), right = Math.max(...xs), bottom = Math.min(...ys), top = Math.max(...ys);
    const x = (left + right) / 2, y = (bottom + top) / 2;
    const c = Math.cos(g.rotationZ), s = Math.sin(g.rotationZ);
    return [{ x: g.x + x*c - y*s, y: g.y + x*s + y*c, angle: g.rotationZ, w: right-left, h: top-bottom }];
  });
}

type Footprint = ReturnType<typeof placementBoxes>[number];

// Separating axes for rotated glyph and logo bounds. Ink can be transparent,
// so this test is advisory and intentionally independent of the factory mask.
export function overlapsArtwork(a:Footprint[], b:Footprint[]) {
  return a.some(l=>b.some(r=>{
    const radius=(box:Footprint,axis:number)=>
      (Math.abs(Math.cos(box.angle-axis))*box.w+Math.abs(Math.sin(box.angle-axis))*box.h)/2;
    return [l.angle,r.angle].every(angle=>[angle,angle+Math.PI/2].every(axis=>
      Math.abs((l.x-r.x)*Math.cos(axis)+(l.y-r.y)*Math.sin(axis)) < radius(l,axis)+radius(r,axis)-1e-7));
  }));
}

// Check interiors too: a logo can completely cover a hole without a single
// corner crossing it. Reject disconnected lettering across separate parts.
export function fitsFace(map: FaceMap, layer: Layer, font?: Font, margin = MIN_EDGE_MARGIN_MM, target?: number) {
  return boxesFit(map, placementBoxes(layer, font), margin, target);
}

export function boxesFit(map: FaceMap, boxes: ReturnType<typeof placementBoxes>, margin: number, target?: number, dxMm=0, dyMm=0) {
  if (!boxes.length) return null;
  const { scale, cells, owner } = map;
  let part = target;
  for (const box of boxes) {
    const c = Math.cos(box.angle), s = Math.sin(box.angle);
    const x = mid + (box.x+dxMm) * scale, y = mid + (box.y+dyMm) * scale;
    const w = box.w * scale / 2, h = box.h * scale / 2;
    const dx = Math.abs(c)*w + Math.abs(s)*h, dy = Math.abs(s)*w + Math.abs(c)*h;
    if (!(x >= dx && y >= dy && x + dx < N && y + dy < N)) return false;
    const centre=Math.round(y)*N+Math.round(x);
    if(!(cells[centre]>margin*scale) || (part!==undefined && owner[centre]!==part))return false;
    for (let j = Math.floor(y-dy); j <= Math.ceil(y+dy); j++) {
      for (let i = Math.floor(x-dx); i <= Math.ceil(x+dx); i++) {
        if (Math.abs((i-x)*c+(j-y)*s) > w+.71 || Math.abs((j-y)*c-(i-x)*s) > h+.71) continue;
        const k = j*N+i;
        part ??= owner[k];
        if (part < 0 || owner[k] !== part || !(cells[k] > margin*scale)) return false;
      }
    }
  }
  return true;
}

// Search near the requested centre before trying larger displacements.
// Never silently shrink a design, jump to another font or change its path.
export function suggestCentre(map: FaceMap, layer: Layer, font?: Font, margin = MIN_EDGE_MARGIN_MM, target?: number) {
  const boxes = placementBoxes(layer, font);
  if (!boxes.length) return null;
  const centre = layer.placement.centre_mm;
  const step = N / map.scale / 64;
  const clamp = (value: number) => Math.max(-mid/map.scale, Math.min(mid/map.scale, value));
  for (let ring = 0; ring <= 64; ring++) {
    for (let j = 0; j <= 2*ring; j++) {
      const i = j % 2 ? (j+1)/2 : -j/2;
      for (const [x, y] of [[i, ring], [i, -ring], [ring, i], [-ring, i]]) {
        const dx = x*step + clamp(centre.x) - centre.x;
        const dy = y*step + clamp(centre.y) - centre.y;
        if (boxesFit(map, boxes.map(b => ({ ...b, x: b.x+dx, y: b.y+dy })), margin, target)) {
          return { x: centre.x+dx, y: centre.y+dy };
        }
      }
    }
  }
  return null;
}

// Try narrow strips missed between the coarse grid points. Anchor the
// broadest glyph on the strip, even when the word centre falls over a hole.
// The square-distance estimate only prunes the search. Every solution must
// pass the full rotated boxes test with the original margin and owner.
function narrowFits(map: FaceMap, layer: Extract<Layer,{kind:"text"}>, font: Font,
  margin:number, target:number|undefined, offer:(fit:Layer)=>boolean) {
  const base={...layer.placement,edge:undefined,layout:"straight" as const,
    rotation_deg:0,centre_mm:{x:0,y:0}};
  const boxes=placementBoxes({...layer,placement:base},font);
  if(!boxes.length)return null;
  const width=(b:typeof boxes[number])=>Math.min(b.w,b.h);
  const anchor=boxes.reduce((a,b)=>width(a)>=width(b)?a:b);
  const {scale,cells,owner}=map;
  const threshold=margin*scale+Math.floor(width(anchor)*scale/Math.sqrt(8));
  const centres:number[]=[];
  for(let k=0;k<cells.length;k++){
    if(cells[k]>threshold && (target===undefined||owner[k]===target))centres.push(k);
  }
  if(!centres.length)return null;
  centres.sort((a,b)=>cells[b]-cells[a]);
  for(let i=0;i<=36;i++){
    const rotation_deg=i%2 ? (i+1)*2.5 : -i*2.5;
    const angle=-rotation_deg*Math.PI/180, c=Math.cos(angle), s=Math.sin(angle);
    const rotated=boxes.map(b=>({...b,x:b.x*c-b.y*s,y:b.x*s+b.y*c,angle}));
    // Check the two ends first to discard strips too short for the line.
    if(rotated.length>2)rotated.splice(1,0,rotated.pop()!);
    for(const k of centres){
      const x=(k%N-mid)/scale-anchor.x*c+anchor.y*s;
      const y=(Math.floor(k/N)-mid)/scale-anchor.x*s-anchor.y*c;
      if(!boxesFit(map,rotated,margin,target,x,y))continue;
      const fit={...layer,placement:{...base,rotation_deg,centre_mm:{x,y}}};
      if(fitsFace(map,fit,font,margin,target) && offer(fit))return fit;
    }
  }
  return null;
}

// Explicit Find fit only. Test native font outlines, not proxy canvas text.
// Preserve size first, then try smaller settings down to the released floor.
export function fitLayer(map: FaceMap, layer: Layer, font: Font | undefined, margin: number, minimum: number, target?: number, smart=false, choices?:Layer[], path?:"straight"|"circle"|"edge",avoid:Footprint[]=[]):Layer|null {
  const size = layer.kind === "logo" ? layer.content.width_mm : layer.style.text_size_mm;
  const floor = layer.kind === "logo" ? Math.min(size,Math.max(.1,map.size/map.scale*.025)) : minimum;
  if (!(size>0) || (layer.kind==="text" && (!font || !layer.content.value.trim()))) return null;
  const offer=(fit:Layer)=>{
    if(!choices)return true;
    const a=fit.placement;
    if(!choices.some(({placement:b})=>a.layout===b.layout && !!a.edge===!!b.edge &&
        Math.abs(a.rotation_deg-b.rotation_deg)<15 &&
        Math.hypot(a.centre_mm.x-b.centre_mm.x,a.centre_mm.y-b.centre_mm.y)<(fit.kind==="logo"?fit.content.width_mm:size)))
      choices.push(fit);
    return choices.length>=3;
  };
  const stacked=layer.kind==="text" && layer.placement.twoRows && layer.placement.layout==="straight";
  if(stacked && !lineBreak(Array.from(layer.content.value)))return null;
  const positions = [];
  const stride=smart?(layer.kind==="logo"?1:3):5;
  for (let y=2;y<N;y+=stride) for(let x=2;x<N;x+=stride) {
    const k=y*N+x;
    if (map.cells[k] > margin*map.scale && (target===undefined || map.owner[k]===target))
      positions.push({x:(x-mid)/map.scale,y:(y-mid)/map.scale, score:map.cells[k]-.16*Math.hypot(x-mid,y-mid)});
  }
  positions.sort((a,b)=>b.score-a.score);
  // A thin sliver can lie entirely between coarse grid samples.
  if (!positions.length && (!smart || layer.kind!=="text")) return null;
  const peak=map.cells.reduce((best,d,k)=>d>best && (target===undefined || map.owner[k]===target)?d:best,0);
  if(peak<=margin*map.scale)return null;
  for (let step=0;step<=6;step++) {
    const n=Math.max(floor,size-(size-floor)*step/6);
    const scaled:Layer=layer.kind==="text"
      ? {...layer,style:{...layer.style,text_size_mm:n}}
      : {...layer,content:{...layer.content,width_mm:n}};
    // Any orientation of a glyph box contains this central square. Skip
    // impossible sizes before tracing a contour or scanning every rotation.
    if(smart && scaled.kind==="text"){
      const boxes=placementBoxes({...scaled,placement:{...scaled.placement,layout:"straight",edge:undefined}},font);
      const span=boxes.reduce((w,b)=>Math.max(w,Math.min(b.w,b.h)),0);
      if(peak<=margin*map.scale+Math.floor(span*map.scale/Math.sqrt(8)))continue;
    }
    const radius=N/map.scale*.34;
    const paths:Layer["placement"][]=[{...layer.placement,edge:undefined}];
    let sharp: Layer | null = null;
    if(smart && !stacked && scaled.kind==="text" && (!path || path==="edge")){
      const edge=fitEdge(map,scaled,font,margin,target);
      if(edge && edge.placement.edge && !gentleEdge(edge.placement.edge))sharp=edge;
      else if(edge && offer(edge))return choices?.[0]??edge;
    }
    if(smart && layer.kind==="logo"){
      for(const offset of [90,45,-45,22.5,-22.5,67.5,-67.5])
        paths.push({...layer.placement,rotation_deg:layer.placement.rotation_deg+offset});
    }
    if(layer.kind==="text") {
      for (const rotation_deg of (smart?[0,45,-45,90,15,-15,30,-30,60,-60,75,-75]:[0,45,-45,90]))
        paths.push({...layer.placement,edge:undefined,layout:"straight",rotation_deg});
      if(!stacked)for(const radius_mm of (smart?[radius,N/map.scale*.42,N/map.scale*.23]:[radius]))
      for(const arc_position_deg of [0,180,90,270])
        paths.push({...layer.placement,edge:undefined,layout:"circle",arc_position_deg,radius_mm,direction:arc_position_deg===180?"ccw":"cw"});
    }
    let recessed: Layer | undefined;
    for(const placement of paths) {
      if(path && placement.layout!==path)continue;
      if(smart && scaled.kind==="text" && placement.layout==="circle"){
        const glyphs=layoutText(font!.data as unknown as TypefaceMetrics,{...scaled,placement});
        if(glyphs.reduce((l,g)=>l+g.advanceMm,0)+Math.max(0,glyphs.length-1)*scaled.style.letter_spacing_mm>Math.PI*placement.radius_mm)continue;
      }
      const candidate={...scaled,placement:{...placement,centre_mm:{x:0,y:0}}};
      const boxes=placementBoxes(candidate,font);
      if(!boxes.length) continue;
      const cx=boxes.reduce((s,b)=>s+b.x,0)/boxes.length;
      const cy=boxes.reduce((s,b)=>s+b.y,0)/boxes.length;
      // Reject large logos using the inscribed square and four corners first.
      // Every surviving placement still goes through the full interior check.
      const logo=scaled.kind==="logo"?boxes[0]:null;
      const inset=logo?Math.floor(Math.min(logo.w,logo.h)*map.scale/Math.sqrt(8)):0;
      if(logo && peak<=margin*map.scale+inset)continue;
      const corners=logo?[1,-1].flatMap(a=>[1,-1].map(b=>{
        const c=Math.cos(logo.angle),s=Math.sin(logo.angle);
        return Math.round((a*logo.w*c-b*logo.h*s)*map.scale/2)+N*Math.round((a*logo.w*s+b*logo.h*c)*map.scale/2);
      })):[];
      for (const {x,y} of positions) {
        if(logo){
          const px=Math.round(mid+x*map.scale),py=Math.round(mid+y*map.scale),k=py*N+px;
          if(n>floor && (px%3!==2 || py%3!==2))continue;
          if(map.cells[k]<=margin*map.scale+inset || corners.some(i=>map.cells[k+i]<=margin*map.scale || map.owner[k+i]!==map.owner[k]))continue;
          if(avoid.length && overlapsArtwork([{...logo,x,y}],avoid))continue;
        }
        const dx=x-cx,dy=y-cy;
        if (boxesFit(map,boxes,margin,target,dx,dy)){
          const fit={...candidate,placement:{...placement,centre_mm:{x:dx,y:dy}}};

          // Rank only verified placements. Keep the original size and all
          // safety constraints if every candidate lies in a deep pocket.
          if (logo && smart && layer.relief?.type === "printed" &&
              enclosedInk(map, Math.round(mid+x*map.scale), Math.round(mid+y*map.scale))) {
            recessed ??= fit;
            continue;
          }
          if(offer(fit))return choices?.[0]??fit;
          if(choices?.length===2 && layer.kind==="text")break;
        }
      }
    }
    if (recessed && !choices?.length) {
      offer(recessed);
      return recessed;
    }
    // Retain a verified tight contour only when no gentler path fits at this size.
    if(sharp && !choices?.length && offer(sharp))return sharp;
    if(n===floor && smart && !stacked && scaled.kind==="text" && !choices?.length && (!path || path==="edge")){
      const vertical=fitSideEdge(map,scaled,font,margin,target);
      if(vertical && offer(vertical))return vertical;
    }
    if(n===floor){
      if(smart && scaled.kind==="text" && font && !choices?.length && !path){
        const fine=narrowFits(map,scaled,font,margin,target,offer);
        if(fine)return choices?.[0]??fine;
      }
      break;
    }
  }
  return choices?.[0]??null;
}

// Reuse silhouette tracing on a clockwise rotated mask so vertical and
// irregular side bands can be followed. Revalidate in the original frame.
export function fitSideEdge(map:FaceMap,layer:Layer,font:Font|undefined,margin:number,target?:number):Layer|null{
  if(layer.kind!=="text" || !font)return null;
  const cells=new Uint16Array(N*N), owner=new Int32Array(N*N);
  for(let y=0;y<N;y++)for(let x=0;x<N;x++){
    const k=y*N+x, j=(N-1-x)*N+y;
    cells[j]=map.cells[k];owner[j]=map.owner[k];
  }
  const match=fitEdge({...map,cells,owner},layer,font,margin,target);
  if(!match)return null;
  const {x,y}=match.placement.centre_mm;
  const result={...match,placement:{...match.placement,rotation_deg:-90,centre_mm:{x:-y,y:x}}};
  return fitsFace(map,result,font,margin,target)?result:null;
}

// Radians. Limit both an abrupt turn between neighbours and accumulated
// bends across the word. Angles here are tangents in the local edge frame.
export function gentleEdge(points: readonly {angle:number}[]) {
  let bend=0;
  for(let i=1;i<points.length;i++){
    const delta=Math.abs(points[i].angle-points[i-1].angle);
    bend+=delta;
    if(delta>Math.PI/10 || bend>Math.PI/4)return false;
  }
  return true;
}

// Project neighbouring rotated outlines onto the axis joining their centres.
// Keeping a positive gap avoids crowded inner corners on a tight baseline.
export function separatedLetters(boxes: ReturnType<typeof placementBoxes>) {
  for(let i=1;i<boxes.length;i++){
    const a=boxes[i-1], b=boxes[i];
    const dx=b.x-a.x, dy=b.y-a.y, axis=Math.atan2(dy,dx);
    const radius=(box:typeof a)=>
      (Math.abs(Math.cos(box.angle-axis))*box.w+Math.abs(Math.sin(box.angle-axis))*box.h)/2;
    if(Math.hypot(dx,dy)<radius(a)+radius(b)+.015*Math.min(a.h,b.h))return false;
  }
  return true;
}

// Trace continuous upper/lower silhouettes on an eroded mask. Each candidate
// belongs to one part. Never connect spans across empty columns or sharp steps.
export function fitEdge(map:FaceMap,layer:Layer,font:Font|undefined,margin:number,target?:number){
  if(!font||layer.kind!=="text"||!layer.content.value.trim())return null;
  const placement={...layer.placement,twoRows:undefined,layout:"straight" as const,rotation_deg:0,
    baseline_offset_mm:0,centre_mm:{x:0,y:0},edge:undefined};
  const flat={...layer,placement};
  const glyphs=layoutText(font.data as unknown as TypefaceMetrics,flat);
  const {scale,cells,owner}=map;
  const height=layer.style.text_size_mm;
  const width=glyphs.reduce((sum,g)=>sum+g.advanceMm,0)+(glyphs.length-1)*layer.style.letter_spacing_mm;
  if(!(width>0)||layer.style.letter_spacing_mm<0)return null;
  let fallback:Layer|null=null;
  type Sample={x:number;y:number;part:number};
  for(const inset of [.65,.73,.81,.9,1,1.25])for(const sign of [1,-1]){
    const runs:Sample[][]=[];
    let run:Sample[]=[];
    for(let x=0;x<N;x++){
      for(let j=0;j<N;j++){
        const y=sign===1?N-1-j:j,k=y*N+x;
        if(cells[k]<=(margin+height*inset)*scale||target!==undefined&&owner[k]!==target)continue;
        const last=run[run.length-1];
        if(!last||last.x+1!==x||last.part!==owner[k]||Math.abs(last.y-y)>4){
          run=[];runs.push(run);
        }
        run.push({x,y,part:owner[k]});break;
      }
    }
    for(const line of runs.sort((a,b)=>b.length-a.length)){
      if(line.length<3)continue;
      const smooth=line.map(({x},i)=>{
        const window=line.slice(Math.max(0,i-5),i+6);
        return {x:(x-mid)/scale,y:(window.reduce((sum,p)=>sum+p.y,0)/window.length-mid)/scale};
      });
      let length=0;
      const dist=smooth.map((p,i)=>i?length+=Math.hypot(p.x-smooth[i-1].x,p.y-smooth[i-1].y):0);
      if(length<width)continue;
      function at(d:number){
        const i=dist.findIndex(v=>v>=d);
        if(i<=0)return smooth[i===0?0:smooth.length-1];
        const f=(d-dist[i-1])/(dist[i]-dist[i-1]);
        return {x:smooth[i-1].x+f*(smooth[i].x-smooth[i-1].x),y:smooth[i-1].y+f*(smooth[i].y-smooth[i-1].y)};
      }
      for(const fraction of [.5,.25,.75,0,1]){
        const start=(length-width)*fraction+width/2;
        const centre=at(start);
        const edge=glyphs.map(g=>{
          const d=start+g.x,p=at(d),a=at(d-g.advanceMm/2),b=at(d+g.advanceMm/2);
          return {x:p.x-centre.x,y:p.y-centre.y,angle:Math.atan2(b.y-a.y,b.x-a.x)};
        });
        if(edge.some((p,i)=>i&&Math.abs(p.angle-edge[i-1].angle)>.65))continue;
        const candidate={...flat,placement:{...placement,centre_mm:centre,edge}};
        if(!fitsFace(map,candidate,font,margin,line[0].part))continue;
        if(separatedLetters(placementBoxes(candidate,font))){
          if(gentleEdge(edge))return candidate;
          fallback??=candidate;
        }
        // Rebuild from the middle at the original advance plus a small gap.
        // Merely flattening the coordinates compresses the final letters.
        const first=edge[0], last=edge[edge.length-1];
        const angle=Math.atan2(last.y-first.y,last.x-first.x);
        for(const weight of [.5,.75,.9]){
          const arc=edge.map(point=>({...point,angle:point.angle+weight*(angle-point.angle)}));
          if(!gentleEdge(arc))continue;
          const pivot=Math.floor(arc.length/2);
          for(const dir of [-1,1]){
            for(let i=pivot+dir;i>=0 && i<arc.length;i+=dir){
              const prev=arc[i-dir], tangent=(prev.angle+arc[i].angle)/2;
              const distance=glyphs[i].x-glyphs[i-dir].x+dir*height*.06;
              arc[i].x=prev.x+Math.cos(tangent)*distance;
              arc[i].y=prev.y+Math.sin(tangent)*distance;
            }
          }
          const softer={...candidate,placement:{...candidate.placement,edge:arc}};
          const boxes=placementBoxes(softer,font);
          if(!separatedLetters(boxes))continue;
          // Shift only within half a letter height of the sampled contour.
          for(const step of [0,-.25,.25,-.5,.5]){
            const dx=step*height;
            if(boxesFit(map,boxes,margin,line[0].part,dx,0))
              return {...softer,placement:{...softer.placement,centre_mm:{x:centre.x+dx,y:centre.y}}};
          }
        }
      }
    }
  }
  return fallback;
}
