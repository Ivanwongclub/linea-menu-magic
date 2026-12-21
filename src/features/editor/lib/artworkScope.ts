import type { DraftRecipe } from "./recipe.ts";
import type { PartIdentity } from "./modelParts.ts";
import { normalizeGradient, type ColourGradient } from "./gradient.ts";
import { normalizeHex } from "./pantone.ts";
import { assignPartFinish, finishTargets } from "./partFinishes.ts";

type Item = {kind:string; id:string};
export type ArtworkStyle = {finish:string} | {colour:string|null} | {gradient:ColourGradient} | {reset:true};

// Only an empty selection means whole model. An unavailable or mixed
// selection must never fall through to an edit of the entire artwork.
export function artworkScope(recipe:DraftRecipe, parts:readonly PartIdentity[], selection:Item|null, multi:Item[]) {
  const items = multi.length ? multi : selection ? [selection] : [];
  const whole = !items.length;
  const mixed = items.some(item=>item.kind!=="part");
  const requested = whole ? parts.map(p=>p.index) : items.map(item=>Number(item.id));
  const indices = mixed || (whole && recipe.colour_locks?.includes("all"))
    ? [] : finishTargets(recipe,parts,requested);
  return {whole, mixed, requested, indices, base:whole && indices.length===parts.length};
}

export function styleArtwork(recipe:DraftRecipe, scope:ReturnType<typeof artworkScope>, style:ArtworkStyle):DraftRecipe {
  if (!recipe.artwork_key || !scope.indices.length || scope.mixed) return recipe;
  const whole = scope.base;
  const next = {...recipe};
  if ("finish" in style) {
    const assigned = assignPartFinish(recipe,scope.indices,style.finish);
    if (!whole) return assigned;
    if (assigned.part_finishes?.[scope.indices[0]]!==style.finish) return recipe;
    next.finish_id = style.finish;
    next.view = {...next.view, model_appearance_mode:"finish"};
  }
  const hex = "colour" in style && style.colour!==null ? normalizeHex(style.colour) : null;
  const gradient = "gradient" in style ? normalizeGradient(style.gradient) : null;
  if (("gradient" in style && !gradient) || ("colour" in style && style.colour!==null && !hex)) return recipe;
  const colours = {...recipe.part_colours};
  const gradients = {...recipe.part_gradients};
  const finishes = {...recipe.part_finishes};
  if (whole) {
    delete next.base_colour;
    delete next.base_colour_hex;
    delete next.base_gradient;
    if (hex) next.base_colour_hex = hex;
    if (gradient) next.base_gradient = gradient;
  }
  for (const i of scope.indices) {
    delete colours[i];
    delete gradients[i];
    if (whole || "reset" in style) delete finishes[i];
    if (!whole && hex) colours[i] = hex;
    if (!whole && gradient) gradients[i] = gradient;
  }
  if (Object.keys(colours).length) next.part_colours = colours; else delete next.part_colours;
  if (Object.keys(gradients).length) next.part_gradients = gradients; else delete next.part_gradients;
  if (Object.keys(finishes).length) next.part_finishes = finishes; else delete next.part_finishes;
  return next;
}
