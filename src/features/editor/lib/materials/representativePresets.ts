import { COPPER_STANDARD, COPPER_RECIPE } from "./copperFixture.ts";
import { materialAssignmentSchema, type MaterialRecipe } from "./recipe.ts";
const neutral: MaterialRecipe = { ...COPPER_RECIPE, conductorF0: undefined, baseColour: "#FFFFFF", brushMode: "off", anisotropy: 0, grooveDepth: 0, grainStrength: 0, oxideCoverage: 0, clearcoat: 0 };
export const REPRESENTATIVE_PRESETS: Record<string, typeof COPPER_STANDARD> = {
  "CYC-0031": COPPER_STANDARD,
  "CYC-0013": materialAssignmentSchema.parse({ kind: "standard", cycCode: "CYC-0013", finishId: "8088e841-f7dd-4c36-ba1b-18633e09682f", recipe: { ...neutral, seed: 13, ...{"conductorF0": [1, 0.782, 0.344], "roughness": 0.06} } }),
  "CYC-0002": materialAssignmentSchema.parse({ kind: "standard", cycCode: "CYC-0002", finishId: "111f536c-efa1-4fb1-947a-78ebf9eef900", recipe: { ...neutral, seed: 2, ...{"conductorF0": [0.66, 0.609, 0.526], "roughness": 0.35, "anisotropy": 0.8, "brushMode": "linear", "grooveDepth": 0.002} } }),
  "CYC-0012": materialAssignmentSchema.parse({ kind: "standard", cycCode: "CYC-0012", finishId: "6d901355-a78b-4655-8615-48f4d846282b", recipe: { ...neutral, seed: 12, ...{"conductorF0": [0.91, 0.778, 0.423], "roughness": 0.55, "grainStrength": 0.1} } }),
  "CYC-0004": materialAssignmentSchema.parse({ kind: "standard", cycCode: "CYC-0004", finishId: "ade07bd4-cd0e-4aee-9389-4b43ff4436e5", recipe: { ...neutral, seed: 4, ...{"conductorF0": [0.10608, 0.1105, 0.11934], "roughness": 0.15} } }),
  "CYC-0106": materialAssignmentSchema.parse({ kind: "standard", cycCode: "CYC-0106", finishId: "f07c67da-f8a3-4210-a661-0b4093a5a1c1", recipe: { ...neutral, seed: 106, ...{"baseColour": "#C1BFC6", "metalness": 0, "roughness": 0.15, "clearcoat": 1, "coatRoughness": 0.1, "ior": 1.5} } }),
  "CYC-0109": materialAssignmentSchema.parse({ kind: "standard", cycCode: "CYC-0109", finishId: "94137b62-d1ca-4f01-9a80-68f43933d683", recipe: { ...neutral, seed: 109, ...{"baseColour": "#BEC6DB", "metalness": 0, "roughness": 0.3, "ior": 1.5, "pearlAmount": 0.8, "pearlIor": 1.3, "pearlThickness": 500} } }),
  "CYC-0108": materialAssignmentSchema.parse({ kind: "standard", cycCode: "CYC-0108", finishId: "358dae1c-9e81-4727-993c-badc36b699a1", recipe: { ...neutral, seed: 108, ...{"baseColour": "#C8CCD3", "metalness": 0, "roughness": 0.85, "ior": 1.46, "grainStrength": 0.06} } }),
};
