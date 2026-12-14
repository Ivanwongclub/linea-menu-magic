import { normalizeHex, normalizePantone, normalizeRgb, pantoneHex } from "../lib/pantone.ts";

export type CalibrationColourInputResult =
  | { ok: true; hex: string; format: "HEX" | "RGB" | "Pantone" }
  | { ok: false; reason: "unsupported-pantone" | "invalid" };

/** Parses a pasted display colour without treating the finish chart HEX as metal F0. */
export function parseCalibrationColourInput(input: string): CalibrationColourInputResult {
  const hex = normalizeHex(input);
  if (hex) return { ok: true, hex, format: "HEX" };
  const rgb = normalizeRgb(input);
  if (rgb) return { ok: true, hex: rgb, format: "RGB" };
  const pantone = normalizePantone(input);
  if (pantone) {
    const resolved = pantoneHex(pantone);
    return resolved
      ? { ok: true, hex: resolved, format: "Pantone" }
      : { ok: false, reason: "unsupported-pantone" };
  }
  return { ok: false, reason: "invalid" };
}
