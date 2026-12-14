import { BASE_FAMILY, METAL_F0, oxideLinear, linearToSrgbHex } from "../../finishes/metalReflectance.ts";
import { COPPER_RECIPE } from "../lib/materials/copperFixture.ts";
import { materialAssignmentSchema, type MaterialAssignment, type MaterialRecipe } from "../lib/materials/recipe.ts";

type MetalFamily = "LIGHT_GOLD" | "NICKEL" | "GUN_METAL" | "ROSE_GOLD" | "ANTI_BRASS" | "ANTI_COPPER" | "ANTI_SILVER";

export interface WincFinishRecipe {
  id: string;
  name: string;
  hex: string;
  roughness: number;
  anisotropy: number;
  ringDegrees: number;
  grooveStrength: number;
  age: number;
  metalFamily: MetalFamily | null;
  pearlNickel?: boolean;
}

/** WINC-provided starting recipes. HEX/R/A/Ring/Grv/Age remain owner-supplied values. */
export const WINC_FINISHES: readonly WincFinishRecipe[] = [
  { id: "WINC-SHINY-LIGHT-GOLD", name: "Shiny Light Gold", hex: "#E6C27A", roughness: 0.15, anisotropy: 0.10, ringDegrees: 0, grooveStrength: 0.05, age: 0, metalFamily: "LIGHT_GOLD" },
  { id: "WINC-BRIGHT-NICKEL", name: "Bright Nickel", hex: "#D8D8D6", roughness: 0.12, anisotropy: 0.10, ringDegrees: 0, grooveStrength: 0.05, age: 0, metalFamily: "NICKEL" },
  { id: "WINC-GUNMETAL", name: "Gunmetal", hex: "#3E4145", roughness: 0.22, anisotropy: 0.15, ringDegrees: 0, grooveStrength: 0.08, age: 0.05, metalFamily: "GUN_METAL" },
  { id: "WINC-ROSE-GOLD", name: "Rose Gold", hex: "#E0A387", roughness: 0.16, anisotropy: 0.10, ringDegrees: 0, grooveStrength: 0.05, age: 0, metalFamily: "ROSE_GOLD" },
  { id: "WINC-ANTIQUE-BRASS", name: "Antique Brass", hex: "#7A6338", roughness: 0.48, anisotropy: 0.45, ringDegrees: 90, grooveStrength: 0.40, age: 0.65, metalFamily: "ANTI_BRASS" },
  { id: "WINC-ANTIQUE-COPPER", name: "Antique Copper", hex: "#573629", roughness: 0.36, anisotropy: 0.64, ringDegrees: 150, grooveStrength: 0.50, age: 0.44, metalFamily: "ANTI_COPPER" },
  { id: "WINC-ANTIQUE-SILVER", name: "Antique Silver", hex: "#8E9091", roughness: 0.45, anisotropy: 0.40, ringDegrees: 80, grooveStrength: 0.35, age: 0.60, metalFamily: "ANTI_SILVER" },
  { id: "WINC-BRUSHED-NICKEL", name: "Brushed Nickel", hex: "#C4C5C4", roughness: 0.32, anisotropy: 0.75, ringDegrees: 180, grooveStrength: 0.45, age: 0.05, metalFamily: "NICKEL" },
  { id: "WINC-MATT-BLACK", name: "Matt Black", hex: "#222325", roughness: 0.68, anisotropy: 0.10, ringDegrees: 0, grooveStrength: 0.15, age: 0, metalFamily: null },
  { id: "WINC-PEARL-NICKEL", name: "Pearl Nickel", hex: "#BFC1C2", roughness: 0.42, anisotropy: 0.20, ringDegrees: 30, grooveStrength: 0.15, age: 0, metalFamily: "NICKEL", pearlNickel: true },
] as const;

/**
 * WINC's Grv value has no supplied unit. Map its normalized 0–1 range to the
 * G1 compiler's supported 0–0.1 mm peak-to-valley physical groove depth.
 */
export function wincGrooveStrengthToDepthMm(strength: number): number {
  if (!Number.isFinite(strength) || strength < 0 || strength > 1) throw new RangeError("WINC groove strength must be between 0 and 1");
  return strength * 0.1;
}

function familyF0(familyName: MetalFamily): readonly [number, number, number] {
  const family = BASE_FAMILY[familyName];
  const f0 = [...METAL_F0[family.metal]] as [number, number, number];
  if (family.blend) {
    const target = METAL_F0[family.blend.toward];
    for (let channel = 0; channel < 3; channel += 1) f0[channel] += (target[channel] - f0[channel]) * family.blend.t;
  }
  return f0;
}

function oxideColour(family: MetalFamily | null, hex: string): string {
  if (!family) return "#111111";
  return linearToSrgbHex(oxideLinear({ base_family: family, surface: null, tone: null, effect: null, tint: null }));
}

function makeRecipe(finish: WincFinishRecipe): MaterialRecipe {
  const conductorF0 = finish.metalFamily ? familyF0(finish.metalFamily) : undefined;
  // A metal's baseColour becomes its specular F0 in Three.js. Keep the
  // supplied HEX as a separate visual reference instead of multiplying it
  // into the conductor reflectance. Dielectrics use HEX as their base colour.
  const baseColour = conductorF0 ? "#FFFFFF" : finish.hex;

  return {
    ...COPPER_RECIPE,
    baseColour,
    conductorF0,
    secondaryColour: oxideColour(finish.metalFamily, finish.hex),
    tone: 0,
    metalness: finish.metalFamily ? 1 : 0,
    roughness: finish.roughness,
    anisotropy: finish.anisotropy,
    // Keep Ring as the owner-provided linear brush direction. Other modes are Lab edits.
    brushMode: "linear",
    brushAngle: finish.ringDegrees,
    brushOrigin: [0, 0],
    groovePitch: 0.08,
    grooveDepth: wincGrooveStrengthToDepthMm(finish.grooveStrength),
    grainStrength: 0,
    microRoughness: 0,
    oxideCoverage: finish.age,
    patinaMode: "softCoverage",
    oxideOrigin: [0, 0],
    patinaSpread: 0.3,
    patinaFieldModel: "organic",
    patinaDetail: 0,
    patinaMorphology: 0,
    patinaMask: "uniform",
    clearcoat: 0,
    coatRoughness: 0.15,
    ior: 1.5,
    // WINC supplied no optical-film values for Pearl Nickel. Keep the unverified
    // interference effect off by default; the Advanced Lab control remains available.
    pearlAmount: 0,
    pearlIor: finish.pearlNickel ? 1.3 : undefined,
    pearlThickness: finish.pearlNickel ? 500 : undefined,
    seed: WINC_FINISHES.indexOf(finish) + 1001,
  };
}

export function wincFinishAssignment(finish: WincFinishRecipe): MaterialAssignment {
  return materialAssignmentSchema.parse({
    kind: "custom",
    sourcePresetId: `winc:${finish.id.toLowerCase().replace(/^winc-/, "")}`,
    recipe: makeRecipe(finish),
  });
}

export function wincRecipeLimitations(finish: WincFinishRecipe): string[] {
  return [
    "The owner-provided WINC values are the starting recipe. Appearance tuning is editable in Material & Finish Lab and saved per finish in this browser; Reset recipe restores these starting values.",
    "The selected online finish image is the owner-approved appearance target. A digital preview comparison does not establish manufacturing process measurements.",
    "Ring is preserved as the linear brush direction. Grv maps to 0–0.1 mm peak-to-valley depth; Age supplies the initial oxidation coverage.",
    ...(finish.pearlNickel ? ["Pearl response is adjustable in Advanced controls; the WINC recipe does not supply thin-film optical measurements, so the initial response is off."] : []),
  ];
}
