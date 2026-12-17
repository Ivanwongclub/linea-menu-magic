import { operation, restrictFace, type Rules } from "../lib/processingRules";
import { buttonKeepOuts, type placementFixture } from "../lib/placementFixtures";
import { useEffect, useLayoutEffect, useMemo, useState } from "react";
import { BufferGeometry, Matrix4, Mesh, type Object3D } from "three";
import type { Font } from "three/examples/jsm/loaders/FontLoader.js";
import { loadBundledFont } from "../lib/fonts";
import { clearance, analyseFace, fitEdge, placementBoxes, fitLayer, fitsFace, suggestCentre, type FaceCheck } from "../lib/faceSafety";
import { useEditorStore } from "../store/useEditorStore";
import { layerRelief, type Layer } from "../lib/recipe";

const identity = new Matrix4();

export function productGeometry(model: Object3D, mesh: Mesh) {
  model.updateMatrix();
  mesh.updateMatrix();
  return mesh.geometry.clone().applyMatrix4(mesh.matrix).applyMatrix4(model.matrix);
}

export function useFaceCheck(model: Object3D, extent: number, hidden: number[], layers: Layer[], enabled: boolean, fixture: ReturnType<typeof placementFixture>, rules?: Rules | null) {
  const active = enabled && layers.length > 0 && extent > 0;
  const analysis = useMemo(() => {
    if (!active) return null;
    const hiddenSet = new Set(hidden);
    // Projection reads positions only. Copying normals, coating attributes
    // and zone buffers for a multi-million-face model can exhaust the tab.
    model.updateMatrix();
    const indices:number[]=[];
    const parts = model.children.flatMap((child, i) => {
      if (!(child instanceof Mesh) || hiddenSet.has(i)) return [];
      indices.push(i);
      child.updateMatrix();
      const geometry = new BufferGeometry();
      const position = child.geometry.getAttribute("position");
      const matrix = model.matrix.clone().multiply(child.matrix);
      geometry.setAttribute("position", matrix.equals(identity) ? position : position.clone().applyMatrix4(matrix));
      geometry.setIndex(child.geometry.index);
      return [geometry];
    });
    try {
      const map = analyseFace(parts, extent, fixture === "button" ? buttonKeepOuts(extent) : []);
      // Keep recipe part IDs stable when earlier meshes are hidden.
      map.owner.forEach((v,k)=>{if(v>=0)map.owner[k]=indices[v];});
      // The audited MO05 pull is part 0. A hidden shell must not unlock its hinge.
      const target = fixture === "pull" ? (hidden.includes(0) ? -1 : 0) : undefined;
      return { map, target };
    }
    finally { parts.forEach(g => g.dispose()); }
  }, [model, extent, hidden, active, fixture]);
  const keys = [...new Set(layers.flatMap(l => l.kind === "text" ? [l.content.font.key] : []))].sort().join("|");
  const [fonts, setFonts] = useState<Record<string, Font>>({});
  useEffect(() => {
    let stale = false;
    if (active && keys) for (const key of keys.split("|")) {
      loadBundledFont(key).then(font => {
        if (!stale) setFonts(old => ({ ...old, [key]: font }));
      }, () => undefined);
    }
    return () => { stale = true; };
  }, [keys, active]);
  useLayoutEffect(() => {
    if (!analysis) return;
    const { map, target } = analysis;
    const part=(layer:Layer)=>target??layer.placement.targetPart;
    const masks = new Map<string,typeof map>();
    let surface:typeof map|undefined;
    const face = (layer:Layer) => {
      const raised=layer.kind==="text" && layer.placement.surfaceFit && layer.placement.conform && layerRelief(layer).type==="emboss";
      const base=raised?(surface??=clearance(map,true)):map;
      if(!rules) return base;
      const op = operation(layer);
      const key=raised?op+"-surface":op;
      if(!masks.has(key)) masks.set(key, restrictFace(base,rules,op));
      return masks.get(key)!;
    };
    const tooSmall=(layer:Layer)=>layer.kind==="text"&&layer.style.text_size_mm<(rules?.minText??0);
    const faceCheck: FaceCheck = layer => !tooSmall(layer)&&fitsFace(face(layer), layer, layer.kind === "text" ? fonts[layer.content.font.key] : undefined, rules?.margin, part(layer));
    useEditorStore.setState({ faceCheck,
      guide:layer=>({map:face(layer),margin:rules?.margin??.5,target:part(layer),boxes:placementBoxes(layer,layer.kind==="text"?fonts[layer.content.font.key]:undefined)}),
      traceEdge:layer=>layer.kind==="text"&&!tooSmall(layer)?fitEdge(face(layer),layer,fonts[layer.content.font.key],rules?.margin??.5,part(layer)):null,
      fitArtwork: (layer,smart,choices) =>
      fitLayer(face(layer),layer,layer.kind==="text"?fonts[layer.content.font.key]:undefined,rules?.margin??.5,rules?.minText??1,part(layer),smart,choices),
      suggestPlacement: layer => tooSmall(layer)?null:
      suggestCentre(face(layer), layer, layer.kind === "text" ? fonts[layer.content.font.key] : undefined, rules?.margin, part(layer)) });
    return () => {
      if (useEditorStore.getState().faceCheck === faceCheck) useEditorStore.setState({ faceCheck: null, guide:null,traceEdge:null,fitArtwork:null, suggestPlacement: null, faceBlocked: false });
    };
  }, [analysis, fonts, rules]);
  return analysis?.map;
}
