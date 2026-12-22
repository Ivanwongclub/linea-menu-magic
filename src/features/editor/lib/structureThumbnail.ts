import type { Mesh } from "three";

// An oblique projection of only the group members. Geometry is shared with the
// viewer. Limit raster work for high-poly assets without changing the model.
export function drawGroup(ctx: CanvasRenderingContext2D, meshes: Mesh[], ids: number[]) {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity,
    total = 0;
  for (const id of ids) {
    const g = meshes[id].geometry;
    if (!g.boundingBox) g.computeBoundingBox();
    const { min, max } = g.boundingBox!;
    x0 = Math.min(x0, min.x + 0.26 * min.z);
    x1 = Math.max(x1, max.x + 0.26 * max.z);
    y0 = Math.min(y0, min.y - 0.18 * max.z);
    y1 = Math.max(y1, max.y - 0.18 * min.z);
    total += g.attributes.position.count;
  }
  const scale = 68 / Math.max(1e-7, x1 - x0, y1 - y0),
    step = 3 * Math.max(1, Math.ceil(total / 45000));
  ctx.clearRect(0, 0, 80, 80);
  ctx.lineWidth = 1.4;
  for (const id of ids) {
    const { position: p, normal: n } = meshes[id].geometry.attributes;
    for (let j = 0; j < p.count; j += step) {
      const light = Math.min(1, Math.abs(0.32 * n.getX(j) + 0.6 * n.getY(j) + 0.7 * n.getZ(j)));
      ctx.fillStyle = ctx.strokeStyle = "hsl(172 24% " + (19 + light * 39) + "%)";
      ctx.beginPath();
      for (let v = j; v < j + 3; v++)
        ctx.lineTo(
          40 + scale * (p.getX(v) + 0.26 * p.getZ(v) - (x0 + x1) / 2),
          40 - scale * (p.getY(v) - 0.18 * p.getZ(v) - (y0 + y1) / 2),
        );
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }
}
