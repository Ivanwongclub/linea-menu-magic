export const DEFAULT_LIGHT_AZIMUTH = 45;
export const DEFAULT_LIGHT_ELEVATION = Math.atan2(37, 25) * 180 / Math.PI;
export const CALIBRATION_LIGHT_RADIUS = Math.hypot(25, 37);

/** Spherical coordinates that preserve the original G1 direction-light vector at the default elevation. */
export function calibrationLightPosition(azimuthDegrees: number, elevationDegrees: number): [number, number, number] {
  const azimuth = azimuthDegrees * Math.PI / 180;
  const elevation = elevationDegrees * Math.PI / 180;
  const horizontal = CALIBRATION_LIGHT_RADIUS * Math.cos(elevation);
  return [horizontal * Math.cos(azimuth), horizontal * Math.sin(azimuth), CALIBRATION_LIGHT_RADIUS * Math.sin(elevation)];
}
