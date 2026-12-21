import { useSyncExternalStore } from "react";
import { Font, FontLoader } from "three/examples/jsm/loaders/FontLoader.js";

/**
 * The bundled fonts (E1 open question 9): Latin OFL faces converted
 * offline to typeface JSON and subset to Latin-1, served from
 * `public/fonts/` with their licence files beside them. Fetched on demand —
 * never in the JS bundle.
 */
export const BUNDLED_FONTS = [
  { key: "poppins-semibold", label: "Poppins SemiBold" },
  { key: "dm-serif-display", label: "DM Serif Display" },
  { key:"noto-hk",label:"Noto Sans HK · 繁體中文" },
] as const;

const cache = new Map<string, Promise<Font>>();

export function loadBundledFont(key: string): Promise<Font> {
  const known = BUNDLED_FONTS.some((f) => f.key === key) ? key : BUNDLED_FONTS[0].key;
  let pending = cache.get(known);
  if (!pending) {
    const controller = new AbortController();
    const deadline = setTimeout(() => controller.abort(), known==="noto-hk"?90000:20000);
    pending = (known==="noto-hk" ? Promise.all([
      fetch(`${import.meta.env.BASE_URL}fonts/NotoSansCJKhk-Regular.otf`,{signal:controller.signal})
        .then(r=>{if(!r.ok)throw Error("HK font unavailable");return r.arrayBuffer()}),
      import("./hkFont")
    ]).then(([bytes,{parseHK}])=>parseHK(bytes)) : fetch(`${import.meta.env.BASE_URL}fonts/${known}.typeface.json`, { signal: controller.signal })
      .then((r) => {
        if (!r.ok) throw new Error(`font ${known}: ${r.status}`);
        return r.json();
      })
      .then((json) => new FontLoader().parse(json)))
      .finally(() => clearTimeout(deadline));
    pending.catch(() => cache.delete(known));
    cache.set(known, pending);
  }
  return pending;
}

// Font loading is shared by the layout solver, stroke checks and 3D meshes.
// A manual retry must wake all three, including consumers that saw a rejection.
let revision = 0;
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export function useFontRetry() {
  return useSyncExternalStore(subscribe, () => revision);
}
export function retryFonts() {
  revision++;
  listeners.forEach(listener => listener());
}
