import { shadeLayers, type SurfaceArrays } from "./surfaceNormals";

self.onmessage = ({ data }: MessageEvent<{parts: SurfaceArrays[]; angle:number}>) => {
  const { parts, angle } = data;
  shadeLayers(parts,angle);
  const buffers = new Set(parts.flatMap(p=>[p.position.buffer,p.normal.buffer]));
  self.postMessage(parts, {transfer:[...buffers]});
};
