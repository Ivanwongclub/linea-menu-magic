import { MATERIAL_PARAMETERS } from "../lib/materials/recipe.ts";
import { gamutMapOklab, hexToLinear, linearToHex, linearToOklab, type RGB } from "../lib/materials/colour.ts";

export const CALIBRATION_TONE_STEP = 0.05;
const roundTone = (value: number) => Math.round(value * 100) / 100;

export function calibrationToneChoices(standardTone: number) {
  const { min, max } = MATERIAL_PARAMETERS.tone;
  return {
    lighter: Math.min(max, roundTone(standardTone + CALIBRATION_TONE_STEP)),
    standard: Math.min(max, Math.max(min, roundTone(standardTone))),
    darker: Math.max(min, roundTone(standardTone - CALIBRATION_TONE_STEP)),
  };
}

/** Exact sRGB chip for the same reflectance tint/F0 and OKLab tone inputs used by the Lab renderer. */
export function calibrationTonePreviewHex(baseColour: string, conductorF0: RGB | undefined, tone: number): string {
  const tint = hexToLinear(baseColour);
  const source: RGB = conductorF0
    ? [tint[0] * conductorF0[0], tint[1] * conductorF0[1], tint[2] * conductorF0[2]]
    : tint;
  if (tone === 0) return linearToHex(source);
  const [lightness, a, b] = linearToOklab(source);
  return linearToHex(gamutMapOklab([lightness + tone * 0.25, a, b]));
}
