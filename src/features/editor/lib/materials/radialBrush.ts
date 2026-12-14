/** Seam-locked whole-period radial grooves at a measured physical outer radius. */
export function radialBrushPeriod(radiusMm: number, requestedPitchMm: number) {
  if (!Number.isFinite(radiusMm) || radiusMm <= 0) throw new RangeError("Radial brush radius must be positive");
  if (!Number.isFinite(requestedPitchMm) || requestedPitchMm <= 0) throw new RangeError("Radial brush pitch must be positive");
  const circumferenceMm = 2 * Math.PI * radiusMm;
  const cycles = Math.max(1, Math.floor(circumferenceMm / requestedPitchMm + 0.5));
  return { cycles, circumferenceMm, effectivePitchMm: circumferenceMm / cycles };
}

/** A 128-texel tile repeated an integer number of times around the radial seam. */
export function radialTexturePeriod(radiusMm: number, requestedCellMm: number) {
  if (!Number.isFinite(radiusMm) || radiusMm <= 0) throw new RangeError("Radial texture radius must be positive");
  if (!Number.isFinite(requestedCellMm) || requestedCellMm <= 0) throw new RangeError("Radial texture cell must be positive");
  const circumferenceMm = 2 * Math.PI * radiusMm;
  const tileCount = Math.max(1, Math.floor(circumferenceMm / requestedCellMm / 128 + 0.5));
  const angularCells = tileCount * 128;
  return { tileCount, angularCells, circumferenceMm, effectiveCellMm: circumferenceMm / angularCells };
}
