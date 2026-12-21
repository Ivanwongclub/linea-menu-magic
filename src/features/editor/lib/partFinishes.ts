import profiles from "../../../../docs/project/WINC-10.json" with { type: "json" };
import type { DraftRecipe } from "./recipe.ts";
import type { PartIdentity } from "./modelParts.ts";

const allowed = new Set(Object.keys(profiles.finishes));

export function normalizePartFinishes(raw: unknown) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  return Object.fromEntries(Object.entries(raw).filter(([key, value]) =>
    /^(0|[1-9]\d*)$/.test(key) && typeof value === "string" && allowed.has(value)));
}

// The recipe stores source indices, never a reference to a user's local shortcuts.
export function finishTargets(recipe: DraftRecipe, parts: readonly PartIdentity[], indices: number[]) {
  const hidden = new Set(recipe.hidden_groups);
  const locks = new Set(recipe.colour_locks);
  const members = new Set(recipe.paint_groups?.flatMap(g =>
    g.members.filter(m => m.kind === "part").map(m => Number(m.id))));
  const wanted = new Set(indices);
  return parts.filter(({index, sourceIndex}) => wanted.has(index) && !hidden.has(index)
    && !hidden.has(sourceIndex) && !locks.has("part:" + index) && !members.has(index)).map(p => p.index);
}

export function assignPartFinish(recipe: DraftRecipe, targets: number[], finish: string | null): DraftRecipe {
  if (!recipe.artwork_key || !targets.length || (finish !== null && !allowed.has(finish))) return recipe;
  const values = {...recipe.part_finishes};
  const colours = {...recipe.part_colours};
  const gradients = {...recipe.part_gradients};
  let changed = false;
  for (const i of targets) {
    if (finish === null) {
      if (values[i]) { delete values[i]; changed = true; }
    } else if (values[i] !== finish || colours[i] || gradients[i]) {
      values[i] = finish;
      delete colours[i];
      delete gradients[i];
      changed = true;
    }
  }
  if (!changed) return recipe;
  const result = {...recipe};
  if (Object.keys(values).length) result.part_finishes = values;
  else delete result.part_finishes;
  if (finish !== null) {
    if (Object.keys(colours).length) result.part_colours = colours;
    else delete result.part_colours;
    if (Object.keys(gradients).length) result.part_gradients = gradients;
    else delete result.part_gradients;
  }
  return result;
}
