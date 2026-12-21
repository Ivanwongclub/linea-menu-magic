import { Box3, Vector3, type Mesh } from "three";

// The long axis of an edge-on buckle can dominate its box. Estimate the
// broad face from area-weighted triangle normals instead of the box alone.
export function artworkDirection(meshes: Mesh[], key: string) {
  const area = [0,0,0];
  const a = new Vector3(), b = new Vector3(), c = new Vector3();
  for (const mesh of meshes) {
    const p = mesh.geometry.getAttribute("position");
    const stride = 3 * Math.max(1, Math.ceil(p.count / 12000));
    for (let i=0; i+2<p.count; i+=stride) {
      a.fromBufferAttribute(p,i);
      b.fromBufferAttribute(p,i+1).sub(a);
      c.fromBufferAttribute(p,i+2).sub(a);
      b.cross(c);
      area[0]+=Math.abs(b.x)*stride;
      area[1]+=Math.abs(b.y)*stride;
      area[2]+=Math.abs(b.z)*stride;
    }
  }
  // The two sides of a relief have similar area. #066 and #069 have their decoration
  // on the reverse of the catalogue plane. Only change the camera.
  if (key==="0158419cd139cadd" || key==="349d24474be45ef8") return new Vector3(.24,.20,-1).normalize();
  if (Math.max(area[0],area[1])>area[2]*1.18) {
    return (area[0]>area[1] ? new Vector3(.98,.18,.28) : new Vector3(-.16,.98,.30)).normalize();
  }
  return new Vector3(-.25,.22,1).normalize();
}

// A shared square-safe home view for the editor and Lab. Display vertices
// already share a centred, pre-oriented local frame. Never move source parts.
export function artworkHome(meshes: Mesh[], key: string) {
  const direction = artworkDirection(meshes, key);
  const bounds = new Box3();
  for (const { geometry } of meshes) {
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    bounds.union(geometry.boundingBox!);
  }
  const size = bounds.getSize(new Vector3());
  // Cylindrical walls can dominate the normal count, hiding the opening.
  // A very shallow plate also needs its front even if it has tall edge facets.
  const roundFace = Math.min(size.x, size.y) > Math.max(size.x, size.y) * 0.9;
  if (direction.x > 0.9 && roundFace && size.z > size.x * 0.5) {
    direction.set(0.48, 0.36, 1).normalize();
  } else if (direction.y > 0.9 && size.z < size.y * 0.35) {
    direction.set(-0.26, 0.23, 1).normalize();
  } else if (direction.x > 0.9) {
    direction.set(1, 0.14, 0.055).normalize();
  } else if (direction.z > 0.9) {
    // Foreshorten the empty space in tall assemblies. Keep the small end
    // towards the camera while maintaining separation between components.
    if (size.y > 1.8 * Math.max(size.x, size.z)) direction.set(-0.18, -0.51, 1);
    else if (size.x > 1.8 * Math.max(size.y, size.z)) direction.set(-0.37, 0.16, 1);
    else if (size.z < Math.min(size.x, size.y) * 0.42) direction.set(0.42, 0.29, 1);
    direction.normalize();
  }

  // Solve the perspective inequalities for each vertex. A projected AABB
  // includes empty corners, especially on rings and disconnected assemblies.
  const right = new Vector3(direction.z, 0, -direction.x).normalize();
  const up = new Vector3().crossVectors(direction, right);
  const centre = bounds.getCenter(new Vector3());
  const fit = 1 / (0.84 * Math.tan(35 * Math.PI / 360));
  const point = new Vector3();
  let distance = 0;
  for (const { geometry } of meshes) {
    const position = geometry.getAttribute("position");
    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position, i).sub(centre);
      const extent = Math.max(Math.abs(point.dot(right)), Math.abs(point.dot(up)));
      distance = Math.max(distance, point.dot(direction) + extent * fit);
    }
  }
  return { direction, distance: Math.max(distance, size.length() * 0.65, 0.001) };
}

const bow = [["Tube","管件"],["Bow","蝴蝶結"],["S","字母 S"],["V","字母 V"],["Backing","薄片"]];
export function partLabel(key: string, i: number, mesh: Mesh, largest: number, en: boolean) {
  const dim = mesh.geometry.boundingBox?.getSize(new Vector3()) ?? new Box3().setFromObject(mesh).getSize(new Vector3());
  const [thin,mid,long] = dim.toArray().sort((a,b)=>a-b);
  const pair = (key==="3e57ded079ebeadf" && bow[i]) || (key==="7ad30c9cf9a262d7" && ["Bow","蝴蝶結"]) ||
    (mesh.userData.pointLayer ? ["Points","頂點"] : i===largest ? ["Body","主體"] :
      long>mid*3 ? ["Strip","長條"] : mid>thin*4 ? ["Plate","薄片"] : ["Part","部件"]);
  return "#" + (i+1) + " " + pair[en?0:1];
}

// Layout is in a separate inspection scene. At zero spread every vertex
// returns to its original position relative to the page centre.
export function spreadLayout(meshes: Mesh[], spread: number) {
  const box = new Box3();
  const boxes = meshes.map(m=>{
    if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
    const bounds=m.geometry.boundingBox!;
    box.union(bounds);
    return bounds;
  });
  const centre=box.getCenter(new Vector3());
  const span=Math.max(.00001,box.getSize(new Vector3()).length());
  const largest = boxes.reduce((best,v,i)=>v.getSize(new Vector3()).lengthSq()>boxes[best].getSize(new Vector3()).lengthSq()?i:best,0);
  const count=meshes.length;
  const cols=Math.ceil(Math.sqrt(count));
  let rank=0;
  return boxes.map((v,i)=>{
    const size=Math.max(span*.00001,v.getSize(new Vector3()).length());
    const radius=count<=7 ? (i===largest ? 1.22 : .61) : 1.84/cols;
    const scale=(1-spread)*2.7/span + spread*radius/size;
    const target=new Vector3();
    if(count<=7 && i!==largest) {
      const theta=Math.PI*.75-rank++*Math.PI*2/(count-1);
      target.set(Math.cos(theta)*1.17,Math.sin(theta)*1.17,0);
    } else if(count>7) {
      target.set((i%cols-(cols-1)/2)*2/cols, (Math.ceil(count/cols)-1-2*Math.floor(i/cols))/cols,0);
    }
    const position=centre.clone().multiplyScalar(-2.7/span).lerp(target.addScaledVector(v.getCenter(new Vector3()),-radius/size),spread);
    return {position, scale};
  });
}
