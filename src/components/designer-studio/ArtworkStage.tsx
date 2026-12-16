import { useEffect, useRef, useState } from "react";
import { catalogue, loadDisplay } from "@/features/editor/lib/displayGeometry";
import { viewer } from "@/features/editor/lib/artworkViewer";
import { finishNames } from "@/features/editor/lib/materials/approvedPreview";

export default function ArtworkStage() {
  const ref = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let stage: ReturnType<typeof viewer> | undefined;
    async function mount() {
      const model = (await catalogue(signal)).find(m => m.id === "030");
      if (!model) throw Error("Missing artwork");
      const parts = await loadDisplay(model, signal, () => {});
      if (signal.aborted) {
        parts.forEach(g => g.dispose());
        return;
      }
      stage = viewer(ref.current!, parts);
      stage.apply(finishNames[3]);
    }
    mount().catch(() => { if (!signal.aborted) setFailed(true); });
    return () => {
      controller.abort();
      stage?.dispose();
    };
  }, []);
  if (failed) return <p role="status" className="p-5">3D preview unavailable</p>;
  return <canvas ref={ref} aria-label="3D artwork" className="h-full w-full bg-[#243739]" />;
}
