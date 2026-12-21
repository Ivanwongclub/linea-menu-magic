import { Vector3, type BufferGeometry } from "three";

export const atlasSize = (count: number) => count <= 65536 ? 2048 : count <= 1048576 ? 4096 : 8192;

// Unique UV islands, with continuous projection on large flat caps. Allocate more pixels to large faces without
// welding vertices, reordering faces or changing the source coordinates.
export function allocateAtlas(geometries: BufferGeometry[]) {
  const steps = atlasSteps(geometries);
  let result = steps.next();
  while (!result.done) result = steps.next();
  return result.value;
}

// Yield only between batches. The area totals and quadtree allocation
// remain in source order, so scheduling cannot move an island.
export type OpeningRegion={matrix:import("three").Matrix4;x:number;y:number;right:number;top:number;floor:number};
export function* atlasSteps(geometries: BufferGeometry[],regions?:OpeningRegion[][]) {
  const count = geometries.reduce((n,g)=>n+g.attributes.position.count/3,0);
  if (!Number.isInteger(count) || !count) throw new Error("No triangles to bake.");
  const size = atlasSize(count);
  const minimum = count*16 <= size*size*(regions?.length ? .85 : 1) ? 4 : 2;
  if (count*minimum*minimum > size*size) throw new Error("Export smaller selections to preserve every face.");
  const area = new Float32Array(count);
  const a = new Vector3(), b = new Vector3(), c = new Vector3();
  // Long thin triangles near lettering need samples along their length.
  // Limit the additional weight to one third of the variable atlas budget.
  const detail=regions?.length?new Float32Array(count):null;
  const u=new Vector3(),v=new Vector3(),w=new Vector3();
  let total=0, i=0,extra=0,part=0;
  for (const g of geometries) {
    const cuts=regions?.[part++];
    const p=g.attributes.position;
    if (g.index || p.count%3) throw new Error("Expected unshared triangle vertices.");
    for (let j=0;j<p.count;j+=3) {
      if (i > 0 && i % 250000 === 0) yield 6 + 4*i/count;
      a.fromBufferAttribute(p,j);
      b.fromBufferAttribute(p,j+1).sub(a);
      c.fromBufferAttribute(p,j+2).sub(a);
      if(detail&&cuts)for(const cut of cuts){
        u.copy(a).applyMatrix4(cut.matrix);
        v.addVectors(a,b).applyMatrix4(cut.matrix);
        w.addVectors(a,c).applyMatrix4(cut.matrix);
        if(Math.max(u.z,v.z,w.z)<cut.floor||Math.min(u.x,v.x,w.x)>cut.right||Math.max(u.x,v.x,w.x)<cut.x||
          Math.min(u.y,v.y,w.y)>cut.top||Math.max(u.y,v.y,w.y)<cut.y)continue;
        extra+=detail[i]=Math.max(u.distanceToSquared(v),u.distanceToSquared(w),v.distanceToSquared(w));
        break;
      }
      total += area[i++] = b.cross(c).length();
    }
  }
  if (!Number.isFinite(total)) throw new Error("Invalid model coordinates.");
  if(detail&&extra>0){
    const boost=total*.5/extra;
    for(let j=0;j<count;j++)area[j]+=detail[j]*boost;
    total*=1.5;
  }
  // Quadtree allocation. Each rounded-down tile fits its share of the budget.

  const bins = new Map<number,number[]>([[size,[0]]]);
  function take(side:number):number {
    const bin=bins.get(side) ?? [];
    if (!bin.length) {
      if (side>=size) throw new Error("Texture atlas is full.");
      const parent=take(side*2);
      bin.push(parent,parent+side,parent+size*side,parent+size*side+side);
      bins.set(side,bin);
    }
    return bin.pop()!;
  }
  // Keep neighbouring coplanar triangles on a single texel grid. This
  // matters for derivative-based radial grooves and signed zone shoulders.
  const caps:{g:BufferGeometry;z:number;area:number;slot:number}[]=[];
  if(count*minimum**2<=size*size/2 && total>0 && geometries.length<4096) {
    let start=0;
    for (const g of geometries) {
      const p=g.attributes.position;
      if(!g.boundingBox) continue;
      const {min,max}=g.boundingBox;
      for (const z of new Set([min.z,max.z])) {
        let sum=0;
        for(let j=0;j<p.count;j+=3) {
          if(p.getZ(j)===z && p.getZ(j+1)===z && p.getZ(j+2)===z) sum+=area[start+j/3];
        }
        // A half-width cap costs a quarter of the atlas. Allow up to
        // fourfold oversampling to resolve narrow, brushed annular faces.
        if(sum>total/16) caps.push({g,z,area:sum,slot:0});
      }
      start+=p.count/3;
    }
    // Prefer outward faces of stacked plates over equally sized internal caps.
    const heights=caps.map(c=>c.z);
    const centreZ=heights.length ? (Math.min(...heights)+Math.max(...heights))/2 : 0;
    caps.sort((a,b)=>b.area-a.area || Math.abs(b.z-centreZ)-Math.abs(a.z-centreZ));
    caps.splice(2);
    for(const cap of caps) cap.slot=take(size/2);
  }
  const remaining=total-caps.reduce((n,c)=>n+c.area,0);
  const budget=(size*size*(1-caps.length/4)-count*minimum**2)/Math.max(remaining,1e-12);
  i=0;
  const planar=new Uint8Array(count);
  const islands: Float32Array[]=[];
  for(const g of geometries){
    const p=g.attributes.position, planes=caps.filter(c=>c.g===g);
    const coords=new Float32Array(g.attributes.position.count*2);
    for(let j=0;j<coords.length;j+=6) {
      if (i > 0 && i % 250000 === 0) yield 10 + 10*i/count;
      const v=j/2;
      const cap=planes.length ? planes.find(c=>p.getZ(v)===c.z && p.getZ(v+1)===c.z && p.getZ(v+2)===c.z) : undefined;
      if(cap) {
        const {min,max}=g.boundingBox!;
        const unit=(size/2-6)/Math.max(max.x-min.x,max.y-min.y);
        for(let k=0;k<3;k++){
          coords[j+k*2]=(cap.slot%size+3+(p.getX(v+k)-min.x)*unit)/size;
          coords[j+k*2+1]=(Math.floor(cap.slot/size)+3+(p.getY(v+k)-min.y)*unit)/size;
        }
        planar[i++]=1;
        continue;
      }
      const share=minimum**2+area[i++]*budget;
      const side=Math.min(1024,2**Math.floor(Math.log2(share)/2)), slot=take(side);
      const x=slot%size, y=Math.floor(slot/size);
      const pad=side>=8 ? 1.5 : 0.5;
      coords[j]=coords[j+4]=(x+pad)/size;
      coords[j+1]=coords[j+3]=(y+pad)/size;
      coords[j+2]=(x+side-pad)/size;
      coords[j+5]=(y+side-pad)/size;
    }
    islands.push(coords);
  }
  return {size,islands,planar};
}
