import { useEffect, useRef } from "react";
import type { BufferGeometry } from "three";

// Only rasterise mounted rows, keeping tiny thumbnails for scrolling back.
// Full-resolution geometry stays in the viewport, never copied into the recipe.
const cache = new WeakMap<BufferGeometry, string>();
export function PartThumbnail({geometry}:{geometry:BufferGeometry}) {
  const ref=useRef<HTMLImageElement>(null);
  useEffect(()=>{
    const image=ref.current;
    if (!image) return;
    image.removeAttribute("src");
    const saved=cache.get(geometry);
    if(saved) {image.src=saved;return;}
    const frame=requestAnimationFrame(()=>{
      const canvas=document.createElement("canvas");
      canvas.width=canvas.height=56;
      const ctx=canvas.getContext("2d");
      if(!ctx) return;
      const p=geometry.getAttribute("position");
      const n=geometry.getAttribute("normal");
      if(!geometry.boundingBox) geometry.computeBoundingBox();
      const {min,max}=geometry.boundingBox!;
      const cx=(min.x+max.x)/2, cy=(min.y+max.y)/2, cz=(min.z+max.z)/2;
      const s=47/Math.max(max.x-min.x+.32*(max.z-min.z),max.y-min.y+.23*(max.z-min.z),1e-8);
      const step=3*Math.max(1,Math.ceil(p.count/36000));
      ctx.lineWidth=1.15;
      for(let i=0;i+2<p.count;i+=step) {
        const light=Math.min(1,Math.abs(n.getZ(i)*.75+n.getY(i)*.6-n.getX(i)*.28));
        ctx.fillStyle=ctx.strokeStyle="hsl(192 20% "+(24+light*37)+"%)";
        ctx.beginPath();
        for(let j=i;j<i+3;j++){
          const z=p.getZ(j)-cz;
          ctx.lineTo(28+s*(p.getX(j)-cx+.32*z),28-s*(p.getY(j)-cy-.23*z));
        }
        ctx.closePath();ctx.fill();ctx.stroke();
      }
      image.src=canvas.toDataURL();
      cache.set(geometry,image.src);
    });
    return ()=>cancelAnimationFrame(frame);
  },[geometry]);
  return <img alt="" ref={ref} width={56} height={56} className="h-[22px] w-[22px] shrink-0 rounded bg-slate-100"/>;
}
