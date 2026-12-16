import { BufferAttribute, BufferGeometry, Group, Mesh, MeshStandardMaterial } from "three";

// Network chunks can cut through a source layer. Share the original arrays
// where possible and only join slices when the layer crosses a chunk boundary.
export function displayLayers(parts: BufferGeometry[], faces: number[], points: number[]) {
  const group = new Group();
  const material = new MeshStandardMaterial();
  let chunk = 0, offset = 0;
  faces.forEach((count, index) => {
    const geometry = new BufferGeometry();
    const length = 9 * count;
    if (!Number.isSafeInteger(length) || length <= 0) throw Error("Invalid layer length");
    const slices: {part: BufferGeometry; start: number; end: number}[] = [];
    for (let remaining = length; remaining > 0;) {
      const part = parts[chunk];
      const available = part?.attributes.position.array.length - offset;
      if (!(available > 0)) throw Error("Missing geometry");
      const n = Math.min(available, remaining);
      slices.push({part, start: offset, end: offset + n});
      offset += n;
      remaining -= n;
      if (n === available) { chunk++; offset = 0; }
    }
    for (const key of ["position","normal"]) {
      const arrays = slices.map(({part,start,end}) => part.attributes[key].array.subarray(start,end));
      const data = arrays.length === 1 ? arrays[0] : new Float32Array(length);
      if (arrays.length > 1) {
        let at = 0;
        for (const a of arrays) { data.set(a,at); at += a.length; }
      }
      geometry.setAttribute(key,new BufferAttribute(data,3));
    }
    const mesh = new Mesh(geometry,material);
    mesh.name = "#" + (index+1) + (points.includes(index) ? " · Points" : "");
    mesh.userData.pointLayer = points.includes(index);
    group.add(mesh);
  });
  if (chunk !== parts.length || offset) throw Error("Unassigned geometry");
  return group;
}
