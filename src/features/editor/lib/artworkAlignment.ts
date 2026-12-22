import { scaleLayers, type Layer } from "./recipe.ts";
import { overlapsArtwork, type placementBoxes } from "./faceSafety.ts";

type Boxes = ReturnType<typeof placementBoxes>;
type Axis = "x" | "y";
type Point = Record<Axis, number>;
export type Alignment = "start" | "middle" | "end" | "distribute";
export type InkBounds = Record<Axis, { start: number; middle: number; end: number }>;
export type GuideLine = { axis: Axis; value: number; gap?: number };
type Measure = (l: Layer) => Boxes;

const span = (start: number, end: number) => ({ start, middle: (start + end) / 2, end });

// Rotated glyphs have separate centres, particularly on curved baselines.
export function inkBounds(boxes: Boxes): InkBounds {
  let left = Infinity, right = -Infinity, top = -Infinity, bottom = Infinity;
  for (const {x,y,w,h,angle} of boxes) {
    const c = Math.abs(Math.cos(angle)), s = Math.abs(Math.sin(angle));
    const dx = (c*w+s*h)/2, dy = (s*w+c*h)/2;
    left = Math.min(left,x-dx); right = Math.max(right,x+dx);
    bottom = Math.min(bottom,y-dy); top = Math.max(top,y+dy);
  }
  return { x: span(left,right), y: span(bottom,top) };
}

export function moveInk(layer: Layer, dx: number, dy: number): Layer {
  const {x,y} = layer.placement.centre_mm;
  return {...layer, placement:{...layer.placement, centre_mm:{x:x+dx,y:y+dy}}};
}

export function transformSet(layers: Layer[], measure: Measure, operation: Alignment | number, axis: Axis = "x") {
  const bounds = inkBounds(layers.flatMap(measure));
  if (typeof operation === "number") {
    if (!Number.isFinite(operation) || operation <= 0) return [];
    return scaleLayers(layers, operation).map(l => moveInk(l,
      bounds.x.middle*(1-operation), bounds.y.middle*(1-operation)));
  }
  const boxes = layers.map(layer=>({layer, size:inkBounds(measure(layer))[axis]}));
  const shift = (layer: Layer, delta: number) => moveInk(layer, axis==="x"?delta:0, axis==="y"?delta:0);
  if (operation !== "distribute") return boxes.map(({layer,size}) => shift(layer, bounds[axis][operation]-size[operation]));
  if (layers.length < 3) return [];
  boxes.sort((a,b)=>a.size.start-b.size.start);
  const gap = (bounds[axis].end-bounds[axis].start-boxes.reduce((acc,b)=>acc+b.size.end-b.size.start,0))/(boxes.length-1);
  if (gap < 0) return [];
  let at = bounds[axis].start;
  return boxes.map(({layer,size})=>{
    const result = shift(layer, at-size.start);
    at += size.end-size.start+gap;
    return result;
  });
}

// Work in face coordinates. The tolerance comes from the current camera scale.
export function snapInk(bounds: InkBounds, peers: InkBounds[], delta: Point, tolerance: Point) {
  const lines: GuideLine[] = [];
  const offset = {...delta};
  for (const axis of ["x","y"] as const) {
    const box = bounds[axis];
    let best = tolerance[axis], line: GuideLine | undefined;
    const consider = (source: number, value: number, gap?: number) => {
      const distance = Math.abs(source + delta[axis] - value);
      if (distance >= best) return;
      best = distance;
      offset[axis] = value-source;
      line = {axis,value,gap};
    };
    consider(box.middle, 0);
    for (const peer of peers) {
      for (const key of ["middle","start","end"] as const) consider(box[key],peer[axis][key]);
    }
    const sorted = peers.map(p=>p[axis]).sort((a,b)=>a.start-b.start);
    for (let i=1;i<sorted.length;i++) {
      const a = sorted[i-1], b = sorted[i];
      const gap = (b.start-a.end-(box.end-box.start))/2;
      if (gap>=0) consider(box.middle,(a.end+b.start)/2,gap);
    }
    if (line) lines.push(line);
  }
  return {offset,lines};
}

export function validSet(current: Layer[], edits: Layer[], measure: Measure, safe: (l: Layer)=>boolean | null) {
  if (!edits.length) return false;
  const ids = new Set(edits.map(l=>l.id));
  const side = edits[0].placement.face ?? "front";
  const others = current.filter(l=>l.visible && !ids.has(l.id) && (l.placement.face??"front")===side).flatMap(measure);
  if (ids.size!==edits.length) return false;
  for (const edit of edits) {
    const old = current.find(l=>l.id===edit.id);
    if (!old?.visible || old.layoutGroup?.pinned || !edit.visible || old.kind!==edit.kind ||
        (old.placement.face??"front")!==side || (edit.placement.face??"front")!==side ||
        old.placement.targetPart!==edit.placement.targetPart || safe(edit)!==true) return false;
    const boxes = measure(edit);
    if (!boxes.length || overlapsArtwork(boxes,others)) return false;
    others.push(...boxes);
  }
  return true;
}

// Stored angles run clockwise. Edge offsets are already in local text space.
export function rotateSet(layers:Layer[], measure:Measure, degrees:number) {
  if(!Number.isFinite(degrees))return [];
  const {x,y}=inkBounds(layers.flatMap(measure));
  const r=degrees*Math.PI/180,c=Math.cos(r),s=Math.sin(r);
  return layers.map(l=>{
    const p=l.placement,dx=p.centre_mm.x-x.middle,dy=p.centre_mm.y-y.middle;
    const key=l.kind==="text"&&p.layout!=="straight"?"arc_position_deg":"rotation_deg";
    return {...l,placement:{...p,[key]:((p[key]+degrees)%360+360)%360,
      centre_mm:{x:x.middle+dx*c+dy*s,y:y.middle-dx*s+dy*c}}};
  });
}

export function nearestGaps(box:InkBounds,peers:InkBounds[]) {
  const result:{axis:Axis;from:number;to:number;at:number}[]=[];
  for(const axis of ["x","y"] as const){
    const cross=axis==="x"?"y":"x";
    for(const before of [true,false]){
      let best:typeof result[number]|undefined;
      for(const peer of peers){
        const lo=Math.max(peer[cross].start,box[cross].start);
        const hi=Math.min(peer[cross].end,box[cross].end);
        if(hi<lo)continue;
        const from=before?peer[axis].end:box[axis].end;
        const to=before?box[axis].start:peer[axis].start;
        if(to>from&&(!best||to-from<best.to-best.from))best={axis,from,to,at:(lo+hi)/2};
      }
      if(best)result.push(best);
    }
  }
  return result;
}
