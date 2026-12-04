import { matchesPart, type PartIdentity } from "./modelParts.ts";
import { isColourLocked, type PartStyleClip } from "./scopedColour.ts";
import type { DraftRecipe } from "./recipe.ts";
import { MAX_ZONES } from "./shaderPatch.ts";

export interface BulkPartTarget {
  kind: string;
  id: string;
}

export interface BulkPartExclusion {
  target: BulkPartTarget;
  reason: "unsupported_target" | "source_part" | "part_unavailable" | "hidden" | "locked" | "zone_capacity";
}

export interface BulkPartResolution {
  eligibleIndices: number[];
  excluded: BulkPartExclusion[];
}

/** Resolve a copied part style against the visible, unlocked selected targets. */
export function resolveBulkPartStyleTargets(
  selection: readonly BulkPartTarget[],
  clip: PartStyleClip,
  parts: readonly (PartIdentity & { name?: string })[],
  hiddenIndices: readonly number[],
  recipe: DraftRecipe,
): BulkPartResolution {
  const hidden = new Set(hiddenIndices);
  const eligibleIndices: number[] = [];
  const excluded: BulkPartExclusion[] = [];

  for (const target of selection) {
    if (target.kind !== "part") {
      excluded.push({ target, reason: "unsupported_target" });
      continue;
    }
    const index = Number(target.id);
    if (!Number.isInteger(index) || index < 0 || !parts.some(part => part.index === index)) {
      excluded.push({ target, reason: "part_unavailable" });
    } else if (index === clip.sourceIndex) {
      excluded.push({ target, reason: "source_part" });
    } else if (parts.some(part => part.index === index && matchesPart(part, hidden))) {
      excluded.push({ target, reason: "hidden" });
    } else if (isColourLocked(recipe, { kind: "part", id: String(index) })) {
      excluded.push({ target, reason: "locked" });
    } else if (clip.material && !(recipe.zones ?? []).some(zone => zone.method === "groups" && zone.groups?.length === 1 && zone.groups[0] === index) && (recipe.zones?.length ?? 0) >= MAX_ZONES) {
      excluded.push({ target, reason: "zone_capacity" });
    } else {
      eligibleIndices.push(index);
    }
  }

  return { eligibleIndices: [...new Set(eligibleIndices)], excluded };
}
