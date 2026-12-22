import {missingGlyphs} from "../lib/jointLayout";
import {trialFit} from "../lib/layoutTrials";
import { processFaces,slopes, type LayoutFace } from "../lib/layoutFaces";
import { operation, previewRules, restrictFace, type Rules } from "../lib/processingRules";
import { buttonKeepOuts, type placementFixture } from "../lib/placementFixtures";
import { useEffect, useLayoutEffect, useMemo, useState } from "react";
import { BufferGeometry, Matrix4, Mesh, type Object3D } from "three";
import type { Font } from "three/examples/jsm/loaders/FontLoader.js";
import { loadBundledFont, retryFonts } from "../lib/fonts";
import { clearance, analyseFace, fitEdge, fitSideEdge, placementBoxes, fitLayer, fitsFace, suggestCentre, type FaceCheck } from "../lib/faceSafety";
import { useEditorStore } from "../store/useEditorStore";
import { layerRelief, type Layer } from "../lib/recipe";

const identity = new Matrix4();

export function productGeometry(model: Object3D, mesh: Mesh) {
  model.updateMatrix();
  mesh.updateMatrix();
  return mesh.geometry.clone().applyMatrix4(mesh.matrix).applyMatrix4(model.matrix);
}

export function useFaceCheck(model: Object3D, extent: number, hidden: number[], layers: Layer[], enabled: boolean, fixture: ReturnType<typeof placementFixture>, rules?: Rules | null, multiFace=false) {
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
    // Retain only projections. All four frames share the source positions;
    // a different side is rasterised only when requested.
    const maps=new Map<LayoutFace,ReturnType<typeof analyseFace>>();
    const getMap=(view:LayoutFace="front")=>{
      const existing=maps.get(view);
      if(existing)return existing;
      const map=analyseFace(parts,extent,fixture==="button"?buttonKeepOuts(extent):[],undefined,view);
      map.owner.forEach((v,k)=>{if(v>=0)map.owner[k]=indices[v];});
      maps.set(view,map);
      return map;
    };
    const target = fixture === "pull" ? (hidden.includes(0) ? -1 : 0) : undefined;
    return { getMap, target, parts };
  }, [model, extent, hidden, active, fixture]);
  useEffect(()=>()=>analysis?.parts.forEach(g=>g.dispose()),[analysis]);
  const keys = [...new Set(layers.flatMap(l => l.kind === "text" ? [l.content.font.key] : []))].sort().join("|");
  const [fonts, setFonts] = useState<Record<string, Font>>({});
  const [failed, setFailed] = useState<string[]>([]);
  useEffect(() => {
    if (!active || !keys) return;
    let stale = false;
    const missing = keys.split("|").filter(key => !fonts[key] && !failed.includes(key));
    if (!missing.length) return;
    // Publish the font metrics together. Replacing the guide between frames
    // cancels an in-progress search, even if the last font is unrelated.
    void Promise.allSettled(missing.map(loadBundledFont)).then(results => {
      if (stale) return;
      const loaded: Record<string, Font> = {};
      const rejected: string[] = [];
      results.forEach((result, i) => {
        if (result.status === "fulfilled") loaded[missing[i]] = result.value;
        else rejected.push(missing[i]);
      });
      if (Object.keys(loaded).length) setFonts(old => ({ ...old, ...loaded }));
      if (rejected.length) setFailed(old => [...old, ...rejected]);
    });
    return () => { stale = true; };
  }, [keys, active, fonts, failed]);
  useLayoutEffect(() => {
    if (!analysis) return;
    const { getMap, target } = analysis;
    const part=(layer:Layer)=>target??layer.placement.targetPart;
    const masks = new Map<string,ReturnType<typeof analyseFace>>();
    const permitted=(l:Layer)=>!l.placement.face||l.placement.face==="front"||
      (multiFace && !fixture && [...processFaces,...slopes].includes(l.placement.face) &&
       l.placement.surfaceFit && l.placement.conform && (processFaces.some(f=>f===l.placement.face)||(l.kind==="text"&&layerRelief(l).type==="emboss")));
    const face = (layer:Layer, ratio=1) => {
      const raised=layer.kind==="text" && layer.placement.surfaceFit && layer.placement.conform && layerRelief(layer).type==="emboss";
      const view=layer.placement.face??"front";
      const map=getMap(view);
      if(!permitted(layer))return {...map,cells:new Uint16Array(map.cells.length)};
      const op = operation(layer);
      const key=view+":"+op+(raised?"-surface":"");
      if (ratio !== 1) {
        const resized = clearance({...map,scale:map.scale/ratio},!!raised);
        return rules ? restrictFace(resized,rules,op,view,!!raised) : resized;
      }
      if(!masks.has(key)){
        const base=raised?clearance(map,true):map;
        masks.set(key,rules?restrictFace(base,rules,op,view,!!raised):base);
      }
      return masks.get(key)!;
    };
    const tooSmall=(layer:Layer)=>layer.kind==="text"&&(layer.style.text_size_mm<(rules?.minText??0)||
      !!fonts[layer.content.font.key]&&missingGlyphs(fonts[layer.content.font.key],layer.content.value).length>0);
    const faceCheck: FaceCheck = layer => !!permitted(layer)&&!tooSmall(layer)&&fitsFace(face(layer), layer, layer.kind === "text" ? fonts[layer.content.font.key] : undefined, rules?.margin, part(layer));
    useEditorStore.setState({ faceCheck,
      layoutFonts: { fonts,getMap,ready: Object.keys(fonts), failed, retry: () => { setFailed([]); retryFonts(); } },
      guide:(layer,ratio)=>({map:face(layer,ratio),minimum:rules?.minText??1,margin:rules?.margin??.5,target:part(layer),boxes:placementBoxes(layer,layer.kind==="text"?fonts[layer.content.font.key]:undefined)}),
      traceEdge:layer=>layer.kind==="text"&&!tooSmall(layer)?(fitEdge(face(layer),layer,fonts[layer.content.font.key],rules?.margin??.5,part(layer)) ?? fitSideEdge(face(layer),layer,fonts[layer.content.font.key],rules?.margin??.5,part(layer))):null,
      trialFit:(layer,size)=>{
        if(!multiFace || fixture || !permitted(layer))return null;
        return trialFit(getMap(layer.placement.face),layer,layer.kind==="text"?fonts[layer.content.font.key]:undefined,rules??previewRules,extent,size,part(layer));
      },
      fitArtwork: (layer,smart,choices,path) => {
        const avoid=layer.kind==="logo" && smart ? useEditorStore.getState().recipe.layers.flatMap(other=>
          other.visible && other.id!==layer.id && (other.placement.face??"front")===(layer.placement.face??"front") && faceCheck(other)
            ? placementBoxes(other,other.kind==="text"?fonts[other.content.font.key]:undefined) : []) : [];
        const search=(exclude:typeof avoid)=>fitLayer(face(layer),layer,layer.kind==="text"?fonts[layer.content.font.key]:undefined,
          rules?.margin??.5,rules?.minText??1,part(layer),smart,choices,path,exclude);
        return search(avoid) ?? (avoid.length ? search([]) : null);
      },
      suggestPlacement: layer => tooSmall(layer)?null:
      suggestCentre(face(layer), layer, layer.kind === "text" ? fonts[layer.content.font.key] : undefined, rules?.margin, part(layer)) });
    return () => {
      if (useEditorStore.getState().faceCheck === faceCheck) useEditorStore.setState({ faceCheck: null, layoutFonts:null, guide:null,trialFit:null,traceEdge:null,fitArtwork:null, suggestPlacement: null, faceBlocked: false });
    };
  }, [analysis, fonts, failed, rules,multiFace,fixture,extent]);
  return analysis?.getMap;
}
