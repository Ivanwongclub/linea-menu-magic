import { BufferAttribute, BufferGeometry, Mesh, type Material } from "three";

// A draw uses a contiguous view of the original typed arrays. The source
// objects remain in the picking tree and keep their individual layer IDs.
export function displayBatches(meshes: Mesh[], finishes?: (string | undefined)[]) {
  const batches: {geometry:BufferGeometry; first:number; end:number}[] = [];
  for (let first=0; first<meshes.length;) {
    const attrs=meshes[first].geometry.attributes;
    const keys=["position","normal"];
    let end=first+1;
    while (end<meshes.length && finishes?.[first]===finishes?.[end] && keys.every(key=>{
      const a=meshes[end-1].geometry.attributes[key].array;
      const b=meshes[end].geometry.attributes[key].array;
      return a.buffer===b.buffer && a.byteOffset+a.byteLength===b.byteOffset;
    })) end++;
    const geometry=new BufferGeometry();
    for(const key of keys) {
      const start=attrs[key].array, last=meshes[end-1].geometry.attributes[key].array;
      const length=(last.byteOffset+last.byteLength-start.byteOffset)/4;
      const attr=new BufferAttribute(new Float32Array(start.buffer,start.byteOffset,length),3);
      geometry.setAttribute(key,attr);
      geometry.setAttribute(key==="position"?"g1ProductMm":"g1ProductNormal",attr);
    }
    batches.push({geometry,first,end});
    first=end;
  }
  return batches;
}

export function visibleRuns(batch:ReturnType<typeof displayBatches>[number], meshes:Mesh[],
  selected:Set<Mesh>, material:Material | ReadonlyMap<Material,number>) {
  const {geometry,first,end}=batch;
  geometry.clearGroups();
  let start=0;
  for(let i=first;i<end;i++) {
    const mesh=meshes[i], count=mesh.geometry.attributes.position.count;
    const slot = material instanceof Map ? material.get(mesh.material) : mesh.material===material ? 0 : undefined;
    if(mesh.visible && !selected.has(mesh) && slot!==undefined) {
      const prev=geometry.groups[geometry.groups.length-1];
      if(prev && prev.materialIndex===slot && prev.start+prev.count===start) prev.count+=count;
      else geometry.addGroup(start,count,slot);
      mesh.layers.set(29);
    }
    start+=count;
  }
}
