import { normalizeHex, normalizeRgb, resolveCustomColour, type BaseColour } from "./pantone.ts";

export type ColourFormat = "hex" | "rgb" | "pantone";

export interface PickerColour {
  hue: number;
  saturation: number;
  brightness: number;
}

export function resolvePaletteColour(format: ColourFormat, input: string, fallback = ""): BaseColour | null {
  if (format === "pantone") return resolveCustomColour({ pantone: input, hex: normalizeRgb(fallback) ?? fallback });
  const hex = format === "rgb" ? normalizeRgb(input) : normalizeHex(input);
  return hex ? { hex, pantone: null } : null;
}

function rgbChannels(hex: string) {
  return [1, 3, 5].map((offset) => Number.parseInt(hex.slice(offset, offset + 2), 16));
}

export function rgbText(hex: string) {
  return rgbChannels(hex).join(", ");
}

export function hexToPickerColour(hex: string, previousHue = 0): PickerColour {
  const [red, green, blue] = rgbChannels(hex).map((channel) => channel / 255);
  const brightness = Math.max(red, green, blue);
  const chroma = brightness - Math.min(red, green, blue);
  if (!chroma) return { hue: previousHue, saturation: 0, brightness };

  let sector: number;
  if (brightness === red) sector = (green - blue) / chroma;
  else if (brightness === green) sector = 2 + (blue - red) / chroma;
  else sector = 4 + (red - green) / chroma;
  return { hue: (sector * 60 + 360) % 360, saturation: chroma / brightness, brightness };
}

export function pickerColourToHex({ hue, saturation, brightness }: PickerColour) {
  const channel = (offset: number) => {
    const sector = (offset + hue / 60) % 6;
    const fraction = brightness * (1 - saturation * Math.max(0, Math.min(sector, 4 - sector, 1)));
    return Math.round(fraction * 255).toString(16).padStart(2, "0");
  };
  return `#${channel(5)}${channel(3)}${channel(1)}`.toUpperCase();
}
