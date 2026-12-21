import { useCallback, useEffect, useRef } from "react";
import { create } from "zustand";
import { useEditorStore } from "./useEditorStore";

type Trial = { owner: symbol; artwork:string; id:string; indices?:number[] };
// Transient UI only. Never write pointer movement to the document or undo history.
export const useFinishHover = create<{trial?:Trial}>(()=>({}));

export function useFinishTrial(indices?:number[]) {
  const artwork = useEditorStore(s=>s.recipe.artwork_key);
  const owner = useRef(Symbol());
  const clear = useCallback(()=>{
    if (useFinishHover.getState().trial?.owner===owner.current) useFinishHover.setState({trial:undefined});
  },[]);
  useEffect(()=>{
    window.addEventListener("blur",clear);
    return ()=>{window.removeEventListener("blur",clear);clear()};
  },[artwork,clear]);
  function start(id:string) {
    if (artwork && (!indices || indices.length)) useFinishHover.setState({trial:{owner:owner.current,artwork,id,indices}});
  }
  function events(id:string) {
    return {
      onPointerEnter:(e:React.PointerEvent)=>{if(e.pointerType!=="touch") start(id)},
      onPointerLeave:clear, onPointerCancel:clear,
      onFocus:(e:React.FocusEvent)=>{if(e.currentTarget.matches(":focus-visible")) start(id)},
      onBlur:clear,
    };
  }
  return {events,clear};
}
