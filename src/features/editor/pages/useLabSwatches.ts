import { useCallback, useState } from "react";
import type { MaterialRecipe } from "../lib/materials/recipe";
import type { LabSet } from "./labCollection";

export interface SwatchRequest {
  id: string;
  key: string;
  recipe: MaterialRecipe;
}
export type SwatchReceiver = (item: SwatchRequest, url: string) => void;

// Keep at most one thumbnail per finish, never put artwork into browser storage.
export function useLabSwatches(code: string, collection: LabSet, context: string) {
  const [shots, setShots] = useState<Record<string, { key: string; url: string }>>({});
  const receive: SwatchReceiver = useCallback(({id, key}, url) => {
    setShots(old => ({ ...old, [id]: {key, url} }));
  }, []);
  const images: Record<string, string> = {};
  const pending: SwatchRequest[] = [];
  for (const [id, {recipe}] of Object.entries(collection)) {
    const key = JSON.stringify([id, context, recipe]);
    if (shots[id]?.key === key) images[id] = shots[id].url;
    else if (id === code) pending.unshift({id, key, recipe});
    else pending.push({id, key, recipe});
  }
  return {images, pending, receive};
}
