import { z } from "zod";
import type { FaceMap } from "./faceSafety.ts";
import { layerRelief, type Layer } from "./recipe.ts";

const fraction = z.number().finite().min(0).max(1);
const area = z.object({
  x: fraction, y: fraction, w: fraction.positive(), h: fraction.positive(),
  shape: z.enum(["rect","ellipse"]),
  mode: z.enum(["allow","deny"]),
  engrave: z.boolean(), print: z.boolean(), logo: z.boolean(),
}).refine(a => a.x+a.w <= 1.00001 && a.y+a.h <= 1.00001);
export const rulesSchema = z.object({
  version: z.literal(1),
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

// Normalised front view, top left origin. At least one single area must grant
// both the requested process and content. Denials always take precedence.
export function allowed(area: Area, op: Operation) {
  return (op.startsWith("print") ? area.print : area.engrave) && (!op.endsWith("Logo") || area.logo);
}

export function restrictFace(map: FaceMap, rules: Rules, op: Operation): FaceMap {
  const n = map.size;
  const cells = new Uint16Array(n*n);
  for (const a of rules.areas) {
    if (a.mode === "allow" && !allowed(a,op)) continue;
    for (let row = Math.floor(n*a.y); row < Math.min(n,Math.ceil(n*(a.y+a.h))); row++) {
      const dy = ((row+.5)/n-a.y)/a.h*2-1;
      for (let col = Math.floor(n*a.x); col < Math.min(n,Math.ceil(n*(a.x+a.w))); col++) {
        const dx = ((col+.5)/n-a.x)/a.w*2-1;
        if (a.shape === "ellipse" ? dx*dx+dy*dy>1 : Math.max(Math.abs(dx),Math.abs(dy))>1) continue;
        const k = (n-1-row)*n+col;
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
