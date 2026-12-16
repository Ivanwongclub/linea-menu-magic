import { Matrix4, Vector2 } from "three";
import type { ZoneContour } from "./zones.ts";

// Capture the drawing camera once. Reproject product points into its clip
// space, not the current camera, so orbiting never moves the design.
export function contourShader(contour: ZoneContour, name: string, uniforms: Record<string,{value:unknown}>) {
  const points = contour.points.slice(0, 64).map(([x,y]) => new Vector2(x,y));
  const count = points.length;
  if (count < 3) return `bool ${name}(vec3 p) { return false; }`;
  uniforms[name+"Matrix"] = { value: new Matrix4().fromArray(contour.matrix) };
  uniforms[name+"Points"] = { value: points };
  return `
uniform mat4 ${name}Matrix;
uniform vec2 ${name}Points[${count}];
bool ${name}(vec3 world) {
  vec4 q = ${name}Matrix * vec4(world, 1.);
  if(q.w <= 0.) return false;
  vec2 p = q.xy / q.w;
  bool inside = false;
  vec2 a = ${name}Points[${count-1}];
  for(int i=0;i<${count};i++){
    vec2 b = ${name}Points[i];
    if ((a.y > p.y) != (b.y > p.y)) {
      if (p.x < (b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x) inside = !inside;
    }
    a = b;
  }
  return inside;
}`;
}
