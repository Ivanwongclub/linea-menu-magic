import { useEffect } from "react";
import { toast } from "sonner";
import { hasArtwork, locate, measureLayer } from "../lib/designFit";
import { useEditorStore } from "../store/useEditorStore";

export function useDesignFit(enabled:boolean, en:boolean) {
  const pending = useEditorStore(s=>s.pendingPlacements[0]);
  const layers = useEditorStore(s=>s.recipe.layers);
  const context = useEditorStore(s=>s.layoutFonts);
  const guide = useEditorStore(s=>s.guide);
  useEffect(()=>{
    if (!pending) return;
    if (!layers.includes(pending) || !hasArtwork(pending)) {
      useEditorStore.setState(s=>s.pendingPlacements[0]===pending ? {pendingPlacements:s.pendingPlacements.slice(1)} : s);
      return;
    }
    if (!enabled || !context || !guide) return;
    const waiting = layers.some(l=>hasArtwork(l) && l.kind==="text" && !context.fonts[l.content.font.key]);
    if (waiting) return;
    const timer = window.setTimeout(()=>{
      const state = useEditorStore.getState();
      if (state.recipe.layers!==layers || state.pendingPlacements[0]!==pending || state.guide!==guide) return;
      const settled = layers.filter(l=>!state.pendingPlacements.includes(l));
      const fit = locate(pending,settled,guide,context.fonts);
      if (!fit || !state.faceCheck?.(fit)) {
        useEditorStore.setState({pendingPlacements:state.pendingPlacements.slice(1)});
        toast.warning(en?"No safe fit here. Try another face or a larger product.":"這裏未找到安全位置，請試另一面或較大尺寸。");
        return;
      }
      // Complete the original edit. Never add a separate history step for a transient placement.
      useEditorStore.setState({pendingPlacements:state.pendingPlacements.slice(1),...(fit===pending ? {} : {
        recipe:{...state.recipe,layers:layers.map(l=>l===pending ? fit : l)}
      })});
      if (fit!==pending) toast.success((en?"Auto fit":"自動定位")+" · "+measureLayer(pending).toFixed(2)+" → "+measureLayer(fit).toFixed(2)+" mm");
    },pending.kind==="text"?350:0);
    return ()=>window.clearTimeout(timer);
  },[pending,layers,enabled,context,guide,en]);
}
