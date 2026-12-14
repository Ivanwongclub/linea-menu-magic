import { z } from "zod";
import { materialRecipeSchema, type MaterialRecipe } from "../lib/materials/recipe.ts";
import { WINC_FINISHES } from "./wincRecipes.ts";

const STORAGE_KEY = "winc-material-calibration-profiles-v1";
const SELECTED_FINISH_KEY = "winc-material-calibration-selected-finish-v1";
const profileEnvelopeSchema = z.object({ version: z.literal(1), finishes: z.record(z.unknown()) }).strict();
const standardToneSchema = z.number().finite().min(-2).max(1);
const finishIds = new Set(WINC_FINISHES.map(finish => finish.id));

export type WincCalibrationProfiles = Partial<Record<string, MaterialRecipe>>;

/** Parse versioned browser data defensively; unknown finishes and invalid recipes are ignored. */
export function parseWincCalibrationProfiles(raw: string | null): WincCalibrationProfiles {
  if (!raw) return {};
  let input: unknown;
  try { input = JSON.parse(raw); } catch { return {}; }
  const envelope = profileEnvelopeSchema.safeParse(input);
  if (!envelope.success) return {};
  const profiles: WincCalibrationProfiles = {};
  for (const [finishId, entry] of Object.entries(envelope.data.finishes)) {
    if (!finishIds.has(finishId) || !entry || typeof entry !== "object") continue;
    const rawRecipe = (entry as { recipe?: unknown }).recipe;
    const migratedRecipe = rawRecipe && typeof rawRecipe === "object" && !Array.isArray(rawRecipe)
      && !("patinaFieldModel" in rawRecipe)
      ? {
          ...rawRecipe,
          // Profiles written by the Lab after the organic fields were introduced
          // relied on those packed channels. Older recipes keep their original G1 field.
          patinaFieldModel: "patinaDetail" in rawRecipe || "patinaMorphology" in rawRecipe || "patinaMode" in rawRecipe
            ? "organic"
            : "legacy",
        }
      : rawRecipe;
    const recipe = materialRecipeSchema.safeParse(migratedRecipe);
    if (recipe.success) profiles[finishId] = recipe.data;
  }
  return profiles;
}

/** Read optional Lab standard tones without invalidating older recipe-only profiles. */
export function parseWincCalibrationStandardTones(raw: string | null): Partial<Record<string, number>> {
  if (!raw) return {};
  let input: unknown;
  try { input = JSON.parse(raw); } catch { return {}; }
  const envelope = profileEnvelopeSchema.safeParse(input);
  if (!envelope.success) return {};
  const tones: Partial<Record<string, number>> = {};
  for (const [finishId, entry] of Object.entries(envelope.data.finishes)) {
    if (!finishIds.has(finishId) || !entry || typeof entry !== "object") continue;
    const candidate = standardToneSchema.safeParse((entry as { standardTone?: unknown }).standardTone);
    if (candidate.success) tones[finishId] = candidate.data;
  }
  return tones;
}

export function serializeWincCalibrationProfiles(profiles: WincCalibrationProfiles, standardTones: Partial<Record<string, number>> = {}): string {
  const finishes: Record<string, { recipe: MaterialRecipe; standardTone?: number }> = {};
  for (const [finishId, recipe] of Object.entries(profiles)) {
    if (!finishIds.has(finishId) || !recipe) continue;
    const validated = materialRecipeSchema.safeParse(recipe);
    if (!validated.success) continue;
    const tone = standardToneSchema.safeParse(standardTones[finishId]);
    finishes[finishId] = tone.success ? { recipe: validated.data, standardTone: tone.data } : { recipe: validated.data };
  }
  return JSON.stringify({ version: 1, finishes });
}

function browserStorage(): Storage | null {
  try { return typeof window === "undefined" ? null : window.localStorage; } catch { return null; }
}

export function loadWincCalibrationProfile(finishId: string): MaterialRecipe | undefined {
  const storage = browserStorage();
  if (!storage || !finishIds.has(finishId)) return undefined;
  try { return parseWincCalibrationProfiles(storage.getItem(STORAGE_KEY))[finishId]; } catch { return undefined; }
}

export function saveWincCalibrationProfile(finishId: string, recipe: MaterialRecipe): void {
  const storage = browserStorage();
  if (!storage || !finishIds.has(finishId)) return;
  const profiles = parseWincCalibrationProfiles(storage.getItem(STORAGE_KEY));
  const standardTones = parseWincCalibrationStandardTones(storage.getItem(STORAGE_KEY));
  profiles[finishId] = materialRecipeSchema.parse(recipe);
  storage.setItem(STORAGE_KEY, serializeWincCalibrationProfiles(profiles, standardTones));
}

export function loadWincCalibrationStandardTone(finishId: string): number | undefined {
  const storage = browserStorage();
  if (!storage || !finishIds.has(finishId)) return undefined;
  try { return parseWincCalibrationStandardTones(storage.getItem(STORAGE_KEY))[finishId]; } catch { return undefined; }
}

export function saveWincCalibrationProfileWithStandardTone(finishId: string, recipe: MaterialRecipe, standardTone: number): void {
  const storage = browserStorage();
  if (!storage || !finishIds.has(finishId)) return;
  const validatedTone = standardToneSchema.parse(standardTone);
  const profiles = parseWincCalibrationProfiles(storage.getItem(STORAGE_KEY));
  const tones = parseWincCalibrationStandardTones(storage.getItem(STORAGE_KEY));
  profiles[finishId] = materialRecipeSchema.parse(recipe);
  tones[finishId] = validatedTone;
  storage.setItem(STORAGE_KEY, serializeWincCalibrationProfiles(profiles, tones));
}

export function clearWincCalibrationProfile(finishId: string): void {
  const storage = browserStorage();
  if (!storage || !finishIds.has(finishId)) return;
  const profiles = parseWincCalibrationProfiles(storage.getItem(STORAGE_KEY));
  const standardTones = parseWincCalibrationStandardTones(storage.getItem(STORAGE_KEY));
  delete profiles[finishId];
  delete standardTones[finishId];
  storage.setItem(STORAGE_KEY, serializeWincCalibrationProfiles(profiles, standardTones));
}

export const WINC_CALIBRATION_PROFILE_STORAGE_KEY = STORAGE_KEY;


export function loadLastSelectedWincFinish(): string | undefined {
  const storage = browserStorage();
  if (!storage) return undefined;
  try {
    const raw: unknown = JSON.parse(storage.getItem(SELECTED_FINISH_KEY) ?? "null");
    if (!raw || typeof raw !== "object") return undefined;
    const candidate = raw as { version?: unknown; finishId?: unknown };
    return candidate.version === 1 && typeof candidate.finishId === "string" && finishIds.has(candidate.finishId)
      ? candidate.finishId : undefined;
  } catch { return undefined; }
}

export function saveLastSelectedWincFinish(finishId: string): void {
  const storage = browserStorage();
  if (storage && finishIds.has(finishId)) storage.setItem(SELECTED_FINISH_KEY, JSON.stringify({ version: 1, finishId }));
}
