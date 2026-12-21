import * as T from "three";

// Only coalesce transient UV bake draws. Never replace source or output
// geometry. Keep consecutive triangles, all attributes and the same transform.
export function batchBakeDraws(
  scene: T.Scene,
  owned: Set<{ dispose(): void }>,
) {
  if (scene.children.length < 512) return 0;
  const limit = 16 * 1024 * 1024;
  let budget = limit;
  const draws = scene.children.slice();
  const small = (g: T.BufferGeometry) =>
    !g.index && !g.groups.length && !Object.keys(g.morphAttributes).length &&
    g.drawRange.start === 0 && g.drawRange.count === Infinity &&
    g.attributes.position.count <= 384 && g.attributes.position.count % 3 === 0 &&
    Object.values(g.attributes).every(a =>
      a instanceof T.BufferAttribute && a.array instanceof Float32Array &&
      !a.normalized && a.count === g.attributes.position.count);
  const remove = new Set<T.Object3D>();
  for (let i = 0; i < draws.length && budget > 0; ) {
    const first = draws[i++];
    if (!(first instanceof T.Mesh) || !small(first.geometry)) continue;
    const group: T.BufferGeometry[] = [first.geometry];
    const names = Object.keys(first.geometry.attributes);
    while (i < draws.length) {
      const next = draws[i];
      if (!(next instanceof T.Mesh) || next.material !== first.material ||
          !first.matrix.equals(next.matrix) || !small(next.geometry)) break;
      const attrs = next.geometry.attributes;
      if (Object.keys(attrs).length !== names.length ||
          names.some(k => attrs[k]?.itemSize !== first.geometry.attributes[k].itemSize)) break;
      group.push(next.geometry);
      i++;
    }
    if (group.length < 8) continue;
    const vertices = group.reduce((n, g) => n + g.attributes.position.count, 0);
    const bytes = vertices * names.reduce((n, k) => n + first.geometry.attributes[k].itemSize * 4, 0);
    if (bytes > budget) continue;
    budget -= bytes;
    const merged = new T.BufferGeometry();
    owned.add(merged);
    for (const name of names) {
      const width = first.geometry.attributes[name].itemSize;
      const array = new Float32Array(vertices * width);
      let offset = 0;
      for (const g of group) {
        const source = g.attributes[name].array;
        array.set(source, offset);
        offset += source.length;
      }
      merged.setAttribute(name, new T.BufferAttribute(array, width));
    }
    first.geometry = merged;
    for (let j = i - group.length + 1; j < i; j++) remove.add(draws[j]);
  }
  if (remove.size) {
    scene.children = draws.filter(draw => !remove.has(draw));
    remove.forEach(draw => { draw.parent = null; });
  }
  return limit - budget;
}

// Share a 32 MiB working allowance between 8K readback and draw batches.
// Two halo rows are additional. Powers of two divide the atlas exactly.
export function readbackRows(size: number, batchBytes: number) {
  // For 2K/4K maps keep the staging array to a quarter of the atlas.
  // The worker still emits the original full-resolution PNG.
  if (size < 8192) return size / 4;
  return batchBytes ? 512 : 1024;
}
