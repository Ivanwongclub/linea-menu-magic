import type {projection,SurfaceTrial} from "../../editor/lib/surfaceTrial";
import { Box3, Mesh, Vector3, type Group } from "three";
import { decoratedFaceRotation } from "../../editor/lib/prepareModel.ts";
import { analyseFace } from "../../editor/lib/faceSafety.ts";
import { placementFixture, buttonKeepOuts } from "../../editor/lib/placementFixtures.ts";
import { restrictFace, type Rules, type Operation } from "../../editor/lib/processingRules.ts";

export type Item = { id:string; code:string; name:string; path:string | null; scale:number | null; family:string; artwork?:boolean; parts?:number; trial?:SurfaceTrial; review?:boolean };
export type Entry = { revision:number; trial?:SurfaceTrial; path:string; scale:number; rules:Rules };
export type Records = Record<string,{ draft?:Entry; live?:Entry }>;
export interface Adapter {
  demo?: boolean;
  analyse?: (item:Item, signal:AbortSignal) => Promise<Analysis>;
  load?: (item:Item, signal:AbortSignal) => Promise<Group>;
  save: (item:Item, rules:Rules, stage:"draft"|"live", revision:number, trial?:SurfaceTrial) => Promise<Entry>;
}

export function reviewIssues(items:Item[]) {
  const counts = new Map<string,number>();
  for (const i of items) if (i.path) counts.set(i.path,(counts.get(i.path) ?? 0)+1);
  return new Map(items.map(i=>[i.id,!i.path ? "missing" : !i.scale || i.scale<=0 ? "scale" :
    counts.get(i.path)!>1 ? "shared" : null]));
}

export function current(row:Item, entry?:Entry) {
  return row.path === entry?.path && row.scale === entry?.scale ? entry : undefined;
}

export function analyseProduct(root:Group, scale:number) {
  const meshes = root.children.filter((m):m is Mesh => m instanceof Mesh);
  if (!meshes.length) throw Error("No surface");
  const fixture = placementFixture(meshes.map(m=>m.geometry));
  root.quaternion.copy(decoratedFaceRotation(root));
  root.scale.setScalar(scale);
  const bounds = new Box3().setFromObject(root,true);
  const size = bounds.getSize(new Vector3());
  const extent = Math.max(size.x,size.y);
  root.position.sub(bounds.getCenter(new Vector3()));
  root.updateMatrixWorld(true);
  const parts = meshes.map(m=>m.geometry.clone().applyMatrix4(m.matrixWorld));
  try {
    const map = analyseFace(parts,extent,fixture==="button" ? buttonKeepOuts(extent) : []);
    if (fixture==="pull") map.cells.forEach((_,k)=>{if (map.owner[k]!==0) map.cells[k]=0;});
    return { map, extent, fixture };
  } finally { parts.forEach(p=>p.dispose()); }
}
export type Analysis = ReturnType<typeof analyseProduct> & {get?:ReturnType<typeof projection>;measure?:(rules:Rules)=>Promise<SurfaceTrial>};
export function coverage(a:Analysis, rules:Rules, op:Operation) {
  const {cells,scale} = restrictFace(a.map,rules,op);
  return cells.reduce((n,v)=>n+Number(v>scale*rules.margin),0)/(scale*scale);
}
export function hasSpace(a:Analysis,rules:Rules) {
  return (["engrave","print"] as const).some(op=>coverage(a,rules,op)>0);
}
