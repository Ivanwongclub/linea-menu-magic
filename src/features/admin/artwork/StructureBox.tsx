import { useState, type PointerEvent } from "react";

export function StructureBox({ pick }: { pick: (from: number[], to: number[], add: boolean) => void }) {
  const [box, draw] = useState<number[][]>();
  function point(e: PointerEvent<HTMLDivElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
  }
  return (
    <div
      data-testid="structure-box"
      className="absolute inset-0 touch-none cursor-crosshair"
      onPointerDown={(e) => {
        if (!e.isPrimary || e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        draw([point(e), point(e)]);
      }}
      onPointerMove={(e) => {
        if (box && e.isPrimary) draw([box[0], point(e)]);
      }}
      onLostPointerCapture={() => draw(undefined)}
      onPointerUp={(e) => {
        if (box && e.isPrimary) {
          pick(box[0], point(e), e.shiftKey);
          draw(undefined);
        }
      }}
    >
      {box && (
        <div
          className="absolute border-2 border-teal-700 bg-teal-500/15 pointer-events-none"
          style={{
            left: 100 * Math.min(box[0][0], box[1][0]) + "%",
            top: 100 * Math.min(box[0][1], box[1][1]) + "%",
            width: 100 * Math.abs(box[0][0] - box[1][0]) + "%",
            height: 100 * Math.abs(box[0][1] - box[1][1]) + "%",
          }}
        />
      )}
    </div>
  );
}
