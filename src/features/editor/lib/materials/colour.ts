// IEC sRGB transfer functions and Björn Ottosson's OKLab transforms, as supplied in the G1 reference.
export type RGB = readonly [number, number, number];

export const clamp = (value: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, value));
export const srgbToLinear = (value: number) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
export const linearToSrgb = (value: number) => value <= 0.0031308 ? 12.92 * value : 1.055 * value ** (1 / 2.4) - 0.055;
export const HEX_COLOUR = /^#[0-9a-f]{6}$/i;

export function hexToLinear(hex: string): RGB {
  if (!HEX_COLOUR.test(hex)) throw new Error("Expected a six-digit sRGB hex colour");
  const channel = (start: number) => srgbToLinear(parseInt(hex.slice(start, start + 2), 16) / 255);
  return [channel(1), channel(3), channel(5)];
}

export function linearToHex(rgb: RGB): string {
  return "#" + rgb.map((channel) => Math.round(linearToSrgb(clamp(channel)) * 255).toString(16).padStart(2, "0")).join("");
}

export function linearToOklab([r, g, b]: RGB): RGB {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995453 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

export function oklabToLinear([lightness, a, b]: RGB): RGB {
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

export function gamutMapOklab([lightness, a, b]: RGB): RGB {
  const l = clamp(lightness);
  const fit = (chroma: number) => oklabToLinear([l, a * chroma, b * chroma]);
  const valid = (rgb: RGB) => rgb.every((value) => value >= -1e-7 && value <= 1 + 1e-7);
  let lo = 0;
  let hi = 1;
  if (valid(fit(1))) lo = 1;
  else {
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      if (valid(fit(mid))) lo = mid;
      else hi = mid;
    }
  }
  const [r, g, blue] = fit(lo);
  return [clamp(r), clamp(g), clamp(blue)];
}

export function interpolateColour(from: string, to: string, fraction: number): string {
  const a = linearToOklab(hexToLinear(from));
  const b = linearToOklab(hexToLinear(to));
  if (!Number.isFinite(fraction)) throw new Error("Expected a finite interpolation fraction");
  const t = clamp(fraction);
  if (t === 0) return from;
  if (t === 1) return to;
  return linearToHex(gamutMapOklab([
    a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t,
  ]));
}
