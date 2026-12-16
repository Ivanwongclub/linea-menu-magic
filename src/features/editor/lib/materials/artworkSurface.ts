import { BufferAttribute, type Group, type Mesh } from "three";
import { shadeLayers, type SurfaceArrays } from "./surfaceNormals";

// Rotate/normalise first, then shade complete layers across network chunk seams.
export async function shadeArtwork(group: Group, angle: number, signal?: AbortSignal) {
  if (!angle) return;
  const geometries = (group.children as Mesh[]).map(m=>m.geometry);
  const parts = geometries.map(g=>({
    position:g.attributes.position.array as Float32Array,
    normal:g.attributes.normal.array as Float32Array,
  }));
  signal?.throwIfAborted();
  if (parts.reduce((n,p)=>n+p.position.length,0) < 450000 || typeof Worker === "undefined") {
    shadeLayers(parts,angle);
    return;
  }
  const worker = new Worker(new URL("./surfaceNormals.worker.ts",import.meta.url), {type:"module"});
  let abort: () => void;
  try {
    const shaded = await new Promise<SurfaceArrays[]>((resolve,reject)=>{
      abort = () => reject(signal?.reason);
      signal?.addEventListener("abort",abort,{once:true});
      worker.onmessage = e => resolve(e.data);
      worker.onerror = e => reject(Error(e.message));
      const buffers = new Set(parts.flatMap(p=>[p.position.buffer,p.normal.buffer]));
      worker.postMessage({parts,angle},[...buffers]);
    });
    shaded.forEach(({position,normal},i)=>{
      geometries[i].setAttribute("position",new BufferAttribute(position,3));
      geometries[i].setAttribute("normal",new BufferAttribute(normal,3));
    });
  } finally {
    signal?.removeEventListener("abort",abort!);
    worker.terminate();
  }
}
