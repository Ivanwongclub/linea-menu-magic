export type Point = [number, number];
export const neutral = { scale: 100, angle: 0, x: 0, y: 0 };

// Work in drawing pixels to keep rotations circular in a non-square view.
export function transformPoint([x,y]: Point, [cx,cy]: Point, settings: typeof neutral, inverse = false): Point {
  const k = inverse ? 100/settings.scale : settings.scale/100;
  const radians = settings.angle * Math.PI / 180 * (inverse ? -1 : 1);
  const dx = x - cx - (inverse ? settings.x : 0);
  const dy = y - cy - (inverse ? settings.y : 0);
  const a = k * Math.cos(radians), b = k * Math.sin(radians);
  return [cx + a*dx - b*dy + (inverse ? 0 : settings.x), cy + b*dx + a*dy + (inverse ? 0 : settings.y)];
}

export function drawingPoints(points: Point[], width: number, height: number) {
  const result = points.map(([x,y]): Point => [(1+x)*width/2,(1-y)*height/2]);
  // Pointer-up can repeat both the last sample and the starting point.
  const [x,y] = result[0];
  while (result.length > 3) {
    const [a,b] = result[result.length-1], [c,d] = result[result.length-2];
    if (Math.min(Math.hypot(a-x,b-y), Math.hypot(a-c,b-d)) >= 1) break;
    result.pop();
  }
  return result;
}

export function centre(points: Point[]): Point {
  const middle = (values: number[]) => (Math.min(...values)+Math.max(...values))/2;
  return [middle(points.map(p=>p[0])),middle(points.map(p=>p[1]))];
}
