import { orientedFit } from "./layoutOptions.ts";
import type { Font } from "three/examples/jsm/loaders/FontLoader.js";
import { fitLayer, fitsFace, overlapsArtwork, placementBoxes, type FaceMap } from "./faceSafety.ts";
import { missingGlyphs } from "./jointLayout.ts";
import { layerRelief, type Layer } from "./recipe.ts";
import { reserve } from "./multiLayout.ts";

type Guide = (layer: Layer) => { map: FaceMap; margin: number; minimum: number; target?: number };
type Fonts = Record<string, Font>;
export const measureLayer = (l: Layer) => l.kind === "logo" ? l.content.width_mm : l.style.text_size_mm;
export const hasArtwork = (l: Layer) => l.visible && (l.kind === "logo" || !!l.content.value.trim());

/** Keep the chosen side and part. Only the requested layer may move. */
export function locate(layer: Layer, others: Layer[], guide: Guide, fonts: Fonts): Layer | null {
  const font = layer.kind === "text" ? fonts[layer.content.font.key] : undefined;
  if (layer.kind === "text" && (!font || missingGlyphs(font, layer.content.value).length)) return null;
  const avoid = others.filter(o => o.id !== layer.id && hasArtwork(o) &&
    (o.placement.face ?? "front") === (layer.placement.face ?? "front"))
    .flatMap(o => placementBoxes(o, o.kind === "text" ? fonts[o.content.font.key] : undefined));
  const valid = (l: Layer) => {
    const { map, margin, minimum, target } = guide(l);
    return (l.kind !== "text" || measureLayer(l) >= minimum) && fitsFace(map,l,font,margin,target)
      && !overlapsArtwork(placementBoxes(l,font),avoid);
  };
  if (valid(layer)) return layer;
  if (layer.layoutGroup?.pinned) return null;
  const probe = layer.kind === "text" && layerRelief(layer).type === "emboss" && layer.placement.conform
    ? {...layer, placement: {...layer.placement, surfaceFit:true}} : layer;
  const {map, margin, minimum, target} = guide(probe);
  if (probe.kind==="logo" || (probe.placement.layout==="straight" && !probe.placement.edge && !probe.placement.twoRows)) {
    const aligned=orientedFit(map,probe,font,margin,minimum,avoid,[probe.placement.rotation_deg],
      Math.max(.1,map.size/map.scale*.025),target);
    if (aligned && valid(aligned)) return aligned;
  }
  const search = probe.kind === "text" ? reserve(map,avoid) : map;
  const sized = (n:number):Layer => probe.kind === "text"
    ? {...probe,style:{...probe.style,text_size_mm:n}} : {...probe,content:{...probe.content,width_mm:n}};
  const top = Math.max(measureLayer(layer),layer.kind === "text" ? minimum : 0);
  const find = (l:Layer) => fitLayer(search,l,font,margin,minimum,target,true,undefined,undefined,avoid);
  let best = find(sized(top));
  if (!best && probe.kind === "text" && !probe.placement.twoRows && probe.placement.layout === "straight" && !probe.placement.edge) {
    const stacked = {...probe,placement:{...probe.placement,twoRows:true}};
    best = find({...stacked,style:{...stacked.style,text_size_mm:top}});
  }
  if (!best || !valid(best)) return null;
  // Refine the gap between the two coarse trials without touching the physical safety floor.
  if (measureLayer(best) < top) {
    const refined = find(sized(Math.min(top,measureLayer(best)+top/6)));
    if (refined && measureLayer(refined) > measureLayer(best) && valid(refined)) best = refined;
  }
  return best;
}

// Keep valid neighbours in place. A failed repair never commits a partial resize.
export function reflow(layers: Layer[], guide: Guide, fonts: Fonts) {
  const result = layers.slice();
  for (const [i,l] of layers.entries()) {
    if (!hasArtwork(l)) continue;
    const fit = locate(l,result,guide,fonts);
    if (!fit) return null;
    result[i] = fit;
  }
  return result;
}
