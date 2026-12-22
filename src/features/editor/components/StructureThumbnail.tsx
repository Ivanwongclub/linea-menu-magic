import { useEffect, useRef } from "react";
import type { Mesh } from "three";

import { drawGroup } from "../lib/structureThumbnail";

export function StructureThumbnail({ meshes, indices }: { meshes: Mesh[]; indices: number[] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!,
      ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, 80, 80);
    let frame = 0;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      frame = requestAnimationFrame(() => drawGroup(ctx, meshes, indices));
    });
    observer.observe(canvas);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [meshes, indices]);
  return (
    <canvas
      aria-hidden="true"
      ref={ref}
      width="80"
      height="80"
      className="shrink-0 h-10 w-10 rounded bg-stone-100"
    />
  );
}
