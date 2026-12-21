import { create } from "zustand";
import { useEditorStore } from "./useEditorStore";

type Menu = { x:number; y:number; hits:number[] };
type CanvasParts = {
  menu: Menu | null;
  reveal: {index:number} | null;
  section: {tab:string} | null;
};

// View-only requests. A repeat click must also reveal a row scrolled out of view.
export const useCanvasParts = create<CanvasParts>(()=>({menu:null,reveal:null,section:null}));

export function pickCanvasPart(index:number, additive=false) {
  const store=useEditorStore.getState();
  store.select({kind:"part",id:String(index)},additive);
  const {selection}=useEditorStore.getState();
  if (selection?.kind==="part") useCanvasParts.setState({reveal:{index:Number(selection.id)}});
}
