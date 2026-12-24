import { finishTargets } from "../lib/partFinishes";
import { materialKey } from "../lib/partSelection";
import { create } from "zustand";
import { useEditorStore } from "./useEditorStore";

type Menu = { x:number; y:number; hits:number[]; chooseOnly?:boolean };
type CanvasParts = {
  editText?: string | null;
  host?: HTMLDivElement|null;
  focus: {index:number} | null;
  box: boolean;
  boxScope?: {key:string;ids:number[]} | null;
  brandingBox?: boolean;
  cycle: {index:number;position:number;total:number} | null;
  menu: Menu | null;
  reveal: {index:number} | null;
  section: {tab:string} | null;
};

// View-only requests. A repeat click must also reveal a row scrolled out of view.
export const useCanvasParts = create<CanvasParts>(()=>({box:false,cycle:null,focus:null,menu:null,reveal:null,section:null}));

export function pickCanvasPart(index:number, additive=false) {
  const store=useEditorStore.getState();
  store.select({kind:"part",id:String(index)},additive);
  const {selection}=useEditorStore.getState();
  if (selection?.kind==="part") useCanvasParts.setState({reveal:{index:Number(selection.id)}});
}

export function editableParts() {
  const {partsReport,recipe,isolatedPartIndex}=useEditorStore.getState();
  if (!partsReport?.inspection || partsReport.inspection.key!==recipe.artwork_key) return [];
  const parts=partsReport.groups;
  return finishTargets(recipe,parts,isolatedPartIndex==null ? parts.map(p=>p.index) : [isolatedPartIndex]);
}

export function selectParts(mode:"same"|"invert"|"box", hits:number[]=[], additive=false) {
  const s=useEditorStore.getState();
  const active=s.selection?.kind==="part"?Number(s.selection.id):null;
  const existing=new Set(s.multiSelection.filter(m=>m.kind==="part").map(m=>Number(m.id)));
  const wanted=new Set(hits);
  const key=active!=null && mode==="same" ? materialKey(s.recipe,active) : null;
  const indices=editableParts().filter(i=>mode==="same" ? key===materialKey(s.recipe,i) :
    mode==="invert" ? !existing.has(i) : wanted.has(i) || (additive && existing.has(i)));
  if (!indices.length && mode!=="invert") return;
  if (active!=null && indices.includes(active)) {
    indices.splice(indices.indexOf(active),1);
    indices.push(active);
  }
  s.setEditorTool("select");
  s.select(null);
  if (indices.length) s.selectRange(indices.map(index=>({kind:"part",id:String(index)})));
  useCanvasParts.setState({cycle:null,reveal:indices.length?{index:indices[indices.length-1]}:null});
}

export function focusPart(index:number) {
  const s=useEditorStore.getState();
  if (s.recipe.hidden_groups?.includes(index)) return;
  s.setEditorTool("select");
  if (s.isolatedPartIndex!=null && s.isolatedPartIndex!==index) s.toggleIsolatePart(s.isolatedPartIndex);
  pickCanvasPart(index);
  useCanvasParts.setState({focus:{index},box:false,cycle:null});
}

export function editCanvasText(id:string) {
  const state = useEditorStore.getState();
  if (!state.recipe.artwork_key || state.zoneDraft || state.zonePicking || state.paintZoneId ||
      !state.recipe.layers.some(l=>l.id===id && l.kind==="text" && l.visible)) return;
  state.select({kind:"layer",id});
  if (useEditorStore.getState().selection?.id===id) useCanvasParts.setState({editText:id});
}
