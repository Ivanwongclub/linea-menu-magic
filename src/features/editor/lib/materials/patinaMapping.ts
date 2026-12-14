/** Physical lattice scale used by the shared procedural patina field. */
export const PATINA_CELL_BASE_MM = 0.08;
export const PATINA_CELL_SPREAD_MM = 0.8;
export const LEGACY_PATINA_EDGE_FRACTION = 0.35;

/** UI-only effective value for the prior normalized edge band on a circular face or cylinder end. */
export function legacyPatinaEdgeWidthMm(halfExtentMm: number): number {
  if (!Number.isFinite(halfExtentMm) || halfExtentMm <= 0) throw new RangeError("Patina half extent must be finite and positive");
  return halfExtentMm * LEGACY_PATINA_EDGE_FRACTION;
}

/** Linear inward edge-band falloff; matches the explicit physical-width GLSL branch. */
export function patinaEdgeBandWeight(distanceToEdgeMm: number, widthMm: number): number {
  if (!Number.isFinite(distanceToEdgeMm) || distanceToEdgeMm < 0) throw new RangeError("Edge distance must be finite and non-negative");
  if (!Number.isFinite(widthMm) || widthMm <= 0) throw new RangeError("Edge width must be finite and positive");
  return 1 - Math.min(1, Math.max(0, distanceToEdgeMm / widthMm));
}

export function patinaCellSizeMm(spread: number): number {
  if (!Number.isFinite(spread) || spread < 0 || spread > 1) throw new RangeError("Patina spread must be between 0 and 1");
  return PATINA_CELL_BASE_MM + PATINA_CELL_SPREAD_MM * spread;
}

/** Approximate world-space wavelengths represented by the packed periodic noise bands. */
export function patinaWavelengthBandsMm(spread: number): { broad: readonly [number, number]; fine: readonly [number, number]; morphology: readonly [number, number]; organicWarp: readonly [number, number] } {
  const cell = patinaCellSizeMm(spread);
  // fieldTexture.ts uses 4–32 broad, 8–64 fine, and 32–96 morphology cells
  // per 128-cell tile, plus 3/5-cell periodic domain warps. These are
  // wavelength estimates, not oxidation spot diameters.
  return {
    broad: [4 * cell, 32 * cell],
    fine: [2 * cell, 16 * cell],
    morphology: [(128 / 96) * cell, 4 * cell],
    organicWarp: [(128 / 5) * cell, (128 / 3) * cell],
  };
}

/** Geometric centre of the estimated morphology wavelength band, in physical mm. */
export function patinaMorphologyBandCenterMm(spread: number, frequency: number): number {
  if (!Number.isFinite(frequency) || frequency <= 0) throw new RangeError("Patina morphology frequency must be finite and positive");
  const [short, long] = patinaWavelengthBandsMm(spread).morphology;
  return Math.sqrt(short * long) / frequency;
}

/** Map a UI target band centre back to the existing persisted frequency control. */
export function patinaMorphologyFrequencyForBandCenterMm(
  spread: number,
  targetCenterMm: number,
  minFrequency: number,
  maxFrequency: number,
): number {
  if (!Number.isFinite(targetCenterMm) || targetCenterMm <= 0) throw new RangeError("Patina morphology wavelength must be finite and positive");
  if (!Number.isFinite(minFrequency) || !Number.isFinite(maxFrequency) || minFrequency <= 0 || maxFrequency < minFrequency) {
    throw new RangeError("Patina morphology frequency limits are invalid");
  }
  const [short, long] = patinaWavelengthBandsMm(spread).morphology;
  const unscaledCenter = Math.sqrt(short * long);
  return Math.min(maxFrequency, Math.max(minFrequency, unscaledCenter / targetCenterMm));
}

/** Estimated broad-band wavelength for the Lab-only connected Fourier field. */
export function connectedPatinaWavelengthBandMm(spread: number, scale: number): readonly [number, number] {
  if (!Number.isFinite(scale) || scale < 0.25 || scale > 8) throw new RangeError("Connected patina scale must be between 0.25 and 8");
  const tileMm = 128 * patinaCellSizeMm(spread);
  return [tileMm / (10 * scale), tileMm / (6 * scale)];
}

/** Geometric centre of the connected field's approximate broad band, in physical mm. */
export function connectedPatinaBandCenterMm(spread: number, scale: number): number {
  const [short, long] = connectedPatinaWavelengthBandMm(spread, scale);
  return Math.sqrt(short * long);
}

/** Convert an estimated physical band centre back into the connected field's active shader scale. */
export function connectedPatinaScaleForBandCenterMm(
  spread: number,
  targetCenterMm: number,
  minScale = 0.25,
  maxScale = 8,
): number {
  if (!Number.isFinite(targetCenterMm) || targetCenterMm <= 0) throw new RangeError("Connected patina wavelength must be finite and positive");
  if (!Number.isFinite(minScale) || !Number.isFinite(maxScale) || minScale <= 0 || maxScale < minScale) throw new RangeError("Connected patina scale limits are invalid");
  const unscaledCenter = connectedPatinaBandCenterMm(spread, 1);
  return Math.min(maxScale, Math.max(minScale, unscaledCenter / targetCenterMm));
}

/** Keep the GLSL expression and the calibration readout tied to one contract. */
export function patinaCellSizeGlsl(spreadExpression: string): string {
  return `(${PATINA_CELL_BASE_MM} + ${PATINA_CELL_SPREAD_MM} * ${spreadExpression})`;
}
