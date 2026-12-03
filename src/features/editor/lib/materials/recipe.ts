import { z } from "zod";
import { HEX_COLOUR, type RGB } from "./colour.ts";

export const MATERIAL_PARAMETERS = {
  tone: { label: "Tone", min: -1, max: 1, step: 0.01 },
  metalness: { label: "Metalness", min: 0, max: 1, step: 0.01 },
  roughness: { label: "Roughness", min: 0.053, max: 1, step: 0.001 },
  anisotropy: { label: "Anisotropy", min: 0, max: 1, step: 0.01 },
  brushAngle: { label: "Groove angle (°)", min: 0, max: 360, step: 1 },
  groovePitch: { label: "Groove pitch (mm)", min: 0.005, max: 2, step: 0.005 },
  grooveDepth: { label: "Groove depth, peak-to-valley (mm)", min: 0, max: 0.1, step: 0.001 },
  grainSize: { label: "Grain size (mm)", min: 0.005, max: 2, step: 0.005 },
  grainStrength: { label: "Grain strength", min: 0, max: 1, step: 0.01 },
  oxideCoverage: { label: "Oxidation coverage", min: 0, max: 1, step: 0.01 },
  patinaSpread: { label: "Patina spread", min: 0, max: 1, step: 0.01 },
  clearcoat: { label: "Clearcoat", min: 0, max: 1, step: 0.01 },
  coatRoughness: { label: "Clearcoat roughness", min: 0.053, max: 1, step: 0.001 },
  ior: { label: "Dielectric IOR", min: 1, max: 2.333, step: 0.01 },
  pearlAmount: { label: "Pearl response (experimental)", min: 0, max: 1, step: 0.01 },
  pearlIor: { label: "Film IOR", min: 1, max: 2.333, step: 0.01 },
  pearlThickness: { label: "Film thickness (nm)", min: 100, max: 1000, step: 5 },
  seed: { label: "Texture seed", min: 0, max: 4294967295, step: 1 },
} as const;

export type NumericParameter = keyof typeof MATERIAL_PARAMETERS;

function numberFor(key: NumericParameter) {
  const { min, max } = MATERIAL_PARAMETERS[key];
  return z.number().finite().min(min).max(max);
}

export const originComponent = z.number().finite().min(-1000).max(1000);
const origin = z.tuple([originComponent, originComponent]).transform(([x, y]): [number, number] => [x, y]);
const colour = z.string().regex(HEX_COLOUR);
const f0Channel = z.number().finite().min(0).max(1);
const conductorF0 = z.tuple([f0Channel, f0Channel, f0Channel]).transform(([r, g, b]): RGB => [r, g, b]);

export const materialRecipeSchema = z.object({
  schemaVersion: z.literal(1),
  baseColour: colour,
  conductorF0: conductorF0.optional(),
  secondaryColour: colour,
  tone: numberFor("tone"),
  metalness: numberFor("metalness"),
  roughness: numberFor("roughness"),
  anisotropy: numberFor("anisotropy"),
  brushMode: z.enum(["off", "linear", "circular"]),
  brushAngle: numberFor("brushAngle"),
  brushOrigin: origin,
  groovePitch: numberFor("groovePitch"),
  grooveDepth: numberFor("grooveDepth"),
  grainSize: numberFor("grainSize"),
  grainStrength: numberFor("grainStrength"),
  oxideCoverage: numberFor("oxideCoverage"),
  oxideOrigin: origin,
  patinaSpread: numberFor("patinaSpread"),
  patinaMask: z.enum(["uniform", "edge"]),
  clearcoat: numberFor("clearcoat"),
  coatRoughness: numberFor("coatRoughness"),
  ior: numberFor("ior").optional(),
  pearlAmount: numberFor("pearlAmount").optional(),
  pearlIor: numberFor("pearlIor").optional(),
  pearlThickness: numberFor("pearlThickness").optional(),
  seed: numberFor("seed").int(),
}).strict();

export type MaterialRecipe = z.infer<typeof materialRecipeSchema>;

export const materialAssignmentSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("standard"),
    finishId: z.string().min(1),
    cycCode: z.string().regex(/^CYC-\d{4}$/),
    recipe: materialRecipeSchema,
  }).strict(),
  z.object({
    kind: z.literal("custom"),
    sourcePresetId: z.string().min(1).optional(),
    recipe: materialRecipeSchema,
  }).strict(),
]);

export function applyCustom(previous: unknown, recipe: unknown) {
  const assignment = materialAssignmentSchema.parse(previous);
  return materialAssignmentSchema.parse({
    kind: "custom",
    recipe,
    sourcePresetId: assignment.kind === "standard" ? assignment.finishId : assignment.sourcePresetId,
  });
}

export function isParameterActive(parameter: NumericParameter, recipe: MaterialRecipe): boolean {
  switch (parameter) {
    case "ior": return recipe.metalness < 1;
    case "pearlAmount": return recipe.metalness < 1;
    case "pearlIor":
    case "pearlThickness": return recipe.metalness < 1 && (recipe.pearlAmount ?? 0) > 0;
    case "brushAngle": return recipe.brushMode === "linear" && (recipe.grooveDepth > 0 || recipe.anisotropy > 0);
    case "anisotropy":
    case "grooveDepth": return recipe.brushMode !== "off";
    case "groovePitch": return recipe.brushMode !== "off" && recipe.grooveDepth > 0;
    case "grainSize": return recipe.grainStrength > 0;
    case "patinaSpread": return recipe.oxideCoverage > 0;
    case "coatRoughness": return recipe.clearcoat > 0;
    case "seed": return recipe.grainStrength > 0 || recipe.oxideCoverage > 0;
    default: return true;
  }
}
