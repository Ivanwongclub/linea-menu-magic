import { Color, MeshPhysicalMaterial, ShaderChunk, Vector2, Vector3 } from "three";
import { gamutMapOklab, hexToLinear, linearToOklab } from "./colour.ts";
import { acquireField } from "./fieldTexture.ts";
import { patinaCellSizeGlsl } from "./patinaMapping.ts";
import { radialBrushPeriod, radialTexturePeriod } from "./radialBrush.ts";
import { reliefShader, type productRelief } from "./productRelief.ts";
import { materialRecipeSchema, type MaterialRecipe } from "./recipe.ts";
import type { MaterialSurface } from "./surfaceFrame.ts";

const DECLARATIONS = /* glsl */ `
varying vec2 vG1Mm;
uniform sampler2D g1Field, g1IslandField, g1ConnectedField;
uniform vec2 g1HalfSize, g1Centre, g1BrushOrigin, g1OxideOrigin, g1Across, g1Along;
uniform vec3 g1Oxide;
uniform float g1Threshold;
uniform float g1MicroRoughness, g1MorphologyScale, g1PatinaFieldModel, g1BoundarySoftness, g1BoundaryRoughness, g1MaterialBlend, g1ReflectanceRetention, g1OxideRoughness;
uniform float g1Mode, g1Anisotropy, g1Pitch, g1Depth, g1RadialCycles, g1RadialGrainCellCount, g1GrainSize, g1Grain,
              g1Coverage, g1Spread, g1Detail, g1Morphology, g1Edge, g1EdgeWidthMm, g1PatchContribution;

vec2 g1Lattice(vec2 mm, float cellMm) {
  return (mm / cellMm + 0.5) / 128.0;
}
float g1GrainAt(vec2 uv) {
  return texture2D(g1Field, uv).r;
}
`;

const OXIDATION = /* glsl */ `
// Keep procedural patina fine enough for small hardware previews while
// retaining a physical, model-size-independent millimetre scale.
vec2 g1OxideUv = g1Lattice(vG1Mm - g1OxideOrigin, ${patinaCellSizeGlsl("g1Spread")});
vec3 g1PatinaSamples = texture2D(g1Field, g1OxideUv).gba;
vec2 g1MorphologyUv = g1Lattice((vG1Mm - g1OxideOrigin) * g1MorphologyScale, ${patinaCellSizeGlsl("g1Spread")});
float g1SmoothPatch = g1PatinaFieldModel < 0.5 ? g1PatinaSamples.x
  : g1PatinaFieldModel < 1.5 ? mix(g1PatinaSamples.y, g1PatinaSamples.z, g1Detail)
  : g1PatinaFieldModel < 2.5 ? texture2D(g1IslandField, g1MorphologyUv).r
  : texture2D(g1ConnectedField, g1MorphologyUv).r;
float g1MorphologyField = g1PatinaFieldModel < 0.5 ? 1.0
  : g1PatinaFieldModel < 2.5 ? g1PatinaSamples.z
  : texture2D(g1ConnectedField, g1MorphologyUv).r;
if (g1PatinaFieldModel > 0.5 && g1PatinaFieldModel < 2.5 && g1Morphology > 0.0 && abs(g1MorphologyScale - 1.0) > 0.0001) {
  g1MorphologyField = texture2D(g1Field, g1MorphologyUv).a;
}
float g1Patch = mix(g1SmoothPatch, g1MorphologyField, g1Morphology);
if (g1PatinaFieldModel > 0.5 && g1PatinaFieldModel < 1.5 && g1BoundaryRoughness > 0.0) {
  float g1EdgeNoise = g1PatinaSamples.z;
  float g1BoundaryBand = 1.0 - smoothstep(0.06, 0.24, abs(g1Patch - g1Threshold));
  g1Patch = clamp(g1Patch + (g1EdgeNoise - 0.5) * 0.18 * g1BoundaryRoughness * g1BoundaryBand, 0.0, 1.0);
}
float g1Rim;
if (g1EdgeWidthMm > 0.0) {
  vec2 g1DistanceToEdgeMm = max(g1HalfSize - abs(vG1Mm - g1Centre), vec2(0.0));
  vec2 g1EdgeWeight = 1.0 - clamp(g1DistanceToEdgeMm / g1EdgeWidthMm, 0.0, 1.0);
  g1Rim = max(g1EdgeWeight.x, g1EdgeWeight.y);
} else {
  vec2 g1EdgeXY = abs(vG1Mm - g1Centre) / g1HalfSize;
  g1Rim = saturate((max(g1EdgeXY.x, g1EdgeXY.y) - 0.65) / 0.35);
}
float g1EdgeField = g1PatchContribution >= 0.0
  ? mix(g1Rim, g1Patch, g1PatchContribution)
  : 0.6 * g1Rim + 0.4 * g1Patch;
float g1PatinaField = mix(g1Patch, g1EdgeField, g1Edge);
float g1Mix = g1Coverage * g1PatinaField;
// Keep clean conductor inputs intact until the physical material is assembled.
`;

const RADIAL_OXIDATION = /* glsl */ `
// Circular calibration discs need an isotropic physical rim instead of the
// rectangular bounds mask used by plates and general planar surfaces.
vec2 g1OxideUv = g1Lattice(vG1Mm - g1OxideOrigin, ${patinaCellSizeGlsl("g1Spread")});
vec3 g1PatinaSamples = texture2D(g1Field, g1OxideUv).gba;
vec2 g1MorphologyUv = g1Lattice((vG1Mm - g1OxideOrigin) * g1MorphologyScale, ${patinaCellSizeGlsl("g1Spread")});
float g1SmoothPatch = g1PatinaFieldModel < 0.5 ? g1PatinaSamples.x
  : g1PatinaFieldModel < 1.5 ? mix(g1PatinaSamples.y, g1PatinaSamples.z, g1Detail)
  : g1PatinaFieldModel < 2.5 ? texture2D(g1IslandField, g1MorphologyUv).r
  : texture2D(g1ConnectedField, g1MorphologyUv).r;
float g1MorphologyField = g1PatinaFieldModel < 0.5 ? 1.0
  : g1PatinaFieldModel < 2.5 ? g1PatinaSamples.z
  : texture2D(g1ConnectedField, g1MorphologyUv).r;
if (g1PatinaFieldModel > 0.5 && g1PatinaFieldModel < 2.5 && g1Morphology > 0.0 && abs(g1MorphologyScale - 1.0) > 0.0001) {
  g1MorphologyField = texture2D(g1Field, g1MorphologyUv).a;
}
float g1Patch = mix(g1SmoothPatch, g1MorphologyField, g1Morphology);
if (g1PatinaFieldModel > 0.5 && g1PatinaFieldModel < 1.5 && g1BoundaryRoughness > 0.0) {
  float g1EdgeNoise = g1PatinaSamples.z;
  float g1BoundaryBand = 1.0 - smoothstep(0.06, 0.24, abs(g1Patch - g1Threshold));
  g1Patch = clamp(g1Patch + (g1EdgeNoise - 0.5) * 0.18 * g1BoundaryRoughness * g1BoundaryBand, 0.0, 1.0);
}
float g1Rim;
if (g1EdgeWidthMm > 0.0) {
  float g1RadiusMm = length(vG1Mm - g1Centre);
  float g1SurfaceRadiusMm = min(g1HalfSize.x, g1HalfSize.y);
  float g1DistanceToEdgeMm = max(g1SurfaceRadiusMm - g1RadiusMm, 0.0);
  g1Rim = 1.0 - clamp(g1DistanceToEdgeMm / g1EdgeWidthMm, 0.0, 1.0);
} else {
  vec2 g1EdgeXY = (vG1Mm - g1Centre) / g1HalfSize;
  g1Rim = saturate((length(g1EdgeXY) - 0.65) / 0.35);
}
float g1EdgeField = g1PatchContribution >= 0.0
  ? mix(g1Rim, g1Patch, g1PatchContribution)
  : 0.6 * g1Rim + 0.4 * g1Patch;
float g1PatinaField = mix(g1Patch, g1EdgeField, g1Edge);
float g1Mix = g1Coverage * g1PatinaField;
// Keep clean conductor inputs intact until the physical material is assembled.
`;

const VOLUME_MAPPING_DECLARATIONS = /* glsl */ `
varying vec3 vR5Mm, vR5Normal, vR5BrushAcrossView;
uniform float r5Size, r5Strength, r5Coverage, r5Spread, r5Detail, r5Morphology, r5MorphologyScale, r5PatinaFieldModel, r5BoundarySoftness, r5BoundaryRoughness, r5MaterialBlend, r5ReflectanceRetention, r5OxideRoughness, r5Edge, r5EdgeWidthMm, r5PatchContribution, r5IsCylinder,
              r5RadialCycles, r5BrushMode, r5BrushPitch, r5BrushDepth, r5MicroRoughness, r5Threshold;
uniform vec3 r5OxideOrigin, r5BrushOrigin, r5BrushAcross;
vec3 r5BrushT;
float r5BrushCentreWeight;
float r5FieldR(vec3 p, vec3 n) {
  vec3 w = pow(abs(normalize(n)), vec3(4.0));
  w /= max(w.x + w.y + w.z, 0.00001);
  return w.x * texture2D(g1Field, (p.yz + 0.5) / 128.0).r
       + w.y * texture2D(g1Field, (p.xz + 0.5) / 128.0).r
       + w.z * texture2D(g1Field, (p.xy + 0.5) / 128.0).r;
}
vec3 r5FieldPatina(vec3 p, vec3 n) {
  vec3 w = pow(abs(normalize(n)), vec3(4.0));
  w /= max(w.x + w.y + w.z, 0.00001);
  return w.x * texture2D(g1Field, (p.yz + 0.5) / 128.0).gba
       + w.y * texture2D(g1Field, (p.xz + 0.5) / 128.0).gba
       + w.z * texture2D(g1Field, (p.xy + 0.5) / 128.0).gba;
}
float r5FieldMorphology(vec3 p, vec3 n) {
  vec3 w = pow(abs(normalize(n)), vec3(4.0));
  w /= max(w.x + w.y + w.z, 0.00001);
  return w.x * texture2D(g1Field, (p.yz + 0.5) / 128.0).a
       + w.y * texture2D(g1Field, (p.xz + 0.5) / 128.0).a
       + w.z * texture2D(g1Field, (p.xy + 0.5) / 128.0).a;
}
float r5FieldIslands(vec3 p, vec3 n) {
  vec3 w = pow(abs(normalize(n)), vec3(4.0));
  w /= max(w.x + w.y + w.z, 0.00001);
  return w.x * texture2D(g1IslandField, (p.yz + 0.5) / 128.0).r
       + w.y * texture2D(g1IslandField, (p.xz + 0.5) / 128.0).r
       + w.z * texture2D(g1IslandField, (p.xy + 0.5) / 128.0).r;
}
float r5FieldConnected(vec3 p, vec3 n) {
  vec3 w = pow(abs(normalize(n)), vec3(4.0));
  w /= max(w.x + w.y + w.z, 0.00001);
  return w.x * texture2D(g1ConnectedField, (p.yz + 0.5) / 128.0).r
       + w.y * texture2D(g1ConnectedField, (p.xz + 0.5) / 128.0).r
       + w.z * texture2D(g1ConnectedField, (p.xy + 0.5) / 128.0).r;
}
`;

const VOLUME_SURFACE = /* glsl */ `
vec3 r5GrainP = vR5Mm / r5Size;
float r5Footprint = max(length(dFdx(r5GrainP)), length(dFdy(r5GrainP)));
float r5Fade = 1.0 - smoothstep(0.25, 0.5, r5Footprint);
float r5Height = r5FieldR(r5GrainP, vR5Normal);
float r5GrooveHeight = 0.0;
if (r5IsCylinder < 0.5) {
  // The radial axis is locked to product coordinates, not to the camera.
  bool radialBrush = r5BrushMode > 1.5;
  vec2 spoke = vR5Mm.xy - r5BrushOrigin.xy;
  float radius = length(spoke);
  float pixel = max(length(dFdx(spoke)), length(dFdy(spoke)));
  float hub = smoothstep(0.0, max(2.0 * pixel, r5BrushPitch), radius);
  vec3 r5AcrossView = radialBrush ? vR5BrushAcrossView / max(radius, 1e-5) : vR5BrushAcrossView;
  vec3 r5AcrossTangent = r5AcrossView - normal * dot(normal, r5AcrossView);
  float r5AcrossLength = length(r5AcrossTangent);
  if (r5BrushMode > 0.5 && r5BrushPitch > 0.0 && r5BrushDepth > 0.0) {
    if (radialBrush) {
      // Analytic angle derivatives avoid an atan seam. Unresolved grooves
      // fade out, leaving the continuous, view-dependent GGX highlight.
      vec2 tangent = vec2(-spoke.y,spoke.x) / max(radius,1e-5);
      vec2 footprint = vec2(dot(tangent,dFdx(spoke)), dot(tangent,dFdy(spoke)));
      float rate = r5RadialCycles / max(radius,1e-5);
      float fade = 1.0 - smoothstep(0.20,0.46,length(footprint)*rate/6.28318530718);
      float angle = radius > 1e-5 ? atan(spoke.y,spoke.x) : 0.0;
      r5GrooveHeight = sin(angle*r5RadialCycles) * min(0.5*r5BrushDepth,0.12/rate) * fade * hub;
    } else {
    float r5Distance = dot(vR5Mm - r5BrushOrigin, r5BrushAcross);
    float r5Frequency = 6.28318530718 / r5BrushPitch;
    float r5CyclesPerPixel = max(abs(dFdx(r5Distance)), abs(dFdy(r5Distance))) / r5BrushPitch;
    float r5GrooveFilter = 1.0 - smoothstep(0.3, 0.5, r5CyclesPerPixel);
    r5GrooveHeight = sin(r5Distance * r5Frequency) * (0.5 * r5BrushDepth) * r5GrooveFilter;
    }
  }
  if (r5AcrossLength > 1e-5) {
    r5BrushT = r5AcrossTangent / r5AcrossLength;
    r5BrushCentreWeight = smoothstep(0.0, 0.08, r5AcrossLength) * step(0.5, r5BrushMode) * (radialBrush ? hub : 1.0);
  } else {
    vec3 r5Fallback = abs(normal.x) < 0.8 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
    r5BrushT = normalize(r5Fallback - normal * dot(normal, r5Fallback));
    r5BrushCentreWeight = 0.0;
  }
}
vec3 r5Dx = dFdx(-vViewPosition), r5Dy = dFdy(-vViewPosition);
vec3 r5Rx = cross(r5Dy, normal), r5Ry = cross(normal, r5Dx);
float r5Det = dot(r5Dx, r5Rx);
if (abs(r5Det) > 1e-12) {
  float r5HeightMm = r5Height * r5Size * r5Strength * r5Fade + r5GrooveHeight;
  normal = normalize(normal - sign(r5Det) * (r5Rx * dFdx(r5HeightMm) + r5Ry * dFdy(r5HeightMm)) / abs(r5Det));
}
float r5OxideCell = ${patinaCellSizeGlsl("r5Spread")};
vec3 r5OxideP = (vR5Mm - r5OxideOrigin) / r5OxideCell;
vec3 r5PatinaSamples = r5FieldPatina(r5OxideP, vR5Normal);
vec3 r5MorphologyP = r5OxideP * r5MorphologyScale;
float r5SmoothPatch = r5PatinaFieldModel < 0.5 ? r5PatinaSamples.x
  : r5PatinaFieldModel < 1.5 ? mix(r5PatinaSamples.y, r5PatinaSamples.z, r5Detail)
  : r5PatinaFieldModel < 2.5 ? r5FieldIslands(r5MorphologyP, vR5Normal)
  : r5FieldConnected(r5MorphologyP, vR5Normal);
float r5MorphologyField = r5PatinaFieldModel < 0.5 ? 1.0
  : r5PatinaFieldModel < 2.5 ? r5PatinaSamples.z
  : r5FieldConnected(r5MorphologyP, vR5Normal);
if (r5PatinaFieldModel > 0.5 && r5PatinaFieldModel < 2.5 && r5Morphology > 0.0 && abs(r5MorphologyScale - 1.0) > 0.0001) {
  r5MorphologyField = r5FieldMorphology(r5MorphologyP, vR5Normal);
}
float r5Patch = mix(r5SmoothPatch, r5MorphologyField, r5Morphology);
if (r5PatinaFieldModel > 0.5 && r5PatinaFieldModel < 1.5 && r5BoundaryRoughness > 0.0) {
  float r5EdgeNoise = r5PatinaSamples.z;
  float r5BoundaryBand = 1.0 - smoothstep(0.06, 0.24, abs(r5Patch - r5Threshold));
  r5Patch = clamp(r5Patch + (r5EdgeNoise - 0.5) * 0.18 * r5BoundaryRoughness * r5BoundaryBand, 0.0, 1.0);
}
float r5AxialRim;
if (r5EdgeWidthMm > 0.0) {
  float r5DistanceToEndMm = max(g1HalfSize.y - abs(vR5Mm.y - g1Centre.y), 0.0);
  r5AxialRim = 1.0 - clamp(r5DistanceToEndMm / r5EdgeWidthMm, 0.0, 1.0);
} else {
  r5AxialRim = saturate((abs((vR5Mm.y - g1Centre.y) / max(g1HalfSize.y, 0.0001)) - 0.65) / 0.35);
}
float r5EdgeField = r5PatchContribution >= 0.0
  ? mix(r5AxialRim, r5Patch, r5PatchContribution)
  : 0.6 * r5AxialRim + 0.4 * r5Patch;
float r5CoverageMask = mix(r5Patch, mix(r5Patch, r5EdgeField, r5Edge), r5IsCylinder);
float r5Mix = r5Coverage * r5CoverageMask;
`;

const SURFACE_NORMAL = /* glsl */ `
vec2 g1BrushMm = vG1Mm - g1BrushOrigin;
float g1Radius = length(g1BrushMm);
float g1Circular = step(1.5, g1Mode);
float g1RadialBrush = step(2.5, g1Mode);
float g1Distance = mix(dot(g1BrushMm, g1Across), g1Radius, g1Circular);
float g1Pixel = max(length(dFdx(vG1Mm)), length(dFdy(vG1Mm)));
vec2 g1Radial = g1Radius > 0.000001 ? g1BrushMm / g1Radius : vec2(1.0, 0.0);
vec2 g1Tangent = vec2(-g1Radial.y, g1Radial.x);
float g1RadialCentre = smoothstep(max(g1Pixel, 0.0001), max(g1Pixel * 2.0, 0.0002), g1Radius);
float g1CentreWeight = mix(1.0, smoothstep(0.0, max(g1Pixel * 2.0, 0.0001), g1Radius), g1Circular);
g1CentreWeight = mix(g1CentreWeight, g1RadialCentre, g1RadialBrush);
vec2 g1Direction = mix(g1Across, g1Radial, g1Circular);
g1Direction = mix(g1Direction, g1Tangent, g1RadialBrush);
vec2 g1AngleVector = mix(vec2(1.0, 0.0), g1Radial, step(0.000001, g1Radius));
float g1RadialAngle = atan(g1AngleVector.y, g1AngleVector.x);
float g1RadialPhase = g1RadialAngle * g1RadialCycles;
float g1RadialCyclesPerPixel = fwidth(g1RadialPhase) / 6.28318530718;
float g1CyclesPerPixel = mix(g1Pixel, fwidth(g1Distance), g1CentreWeight) / g1Pitch;
g1CyclesPerPixel = mix(g1CyclesPerPixel, g1RadialCyclesPerPixel, g1RadialBrush);
float g1Filter = 1.0 - smoothstep(0.3, 0.5, g1CyclesPerPixel);
float g1Frequency = 6.28318530718 / g1Pitch;
float g1CircularSlope = cos(g1Distance * g1Frequency) * (0.5 * g1Depth) * g1Frequency;
float g1RadialSlope = cos(g1RadialPhase) * (0.5 * g1Depth) * g1RadialCycles / max(g1Radius, g1Pixel * 0.5);
float g1Slope = step(0.5, g1Mode) * g1CentreWeight * g1Filter
  * mix(g1CircularSlope, g1RadialSlope, g1RadialBrush);
vec2 g1GrainUv = g1Lattice(vG1Mm, g1GrainSize);
vec2 g1CellStep = vec2(0.1 / 128.0, 0.0);
vec2 g1GrainSlope = vec2(
  g1GrainAt(g1GrainUv + g1CellStep.xy) - g1GrainAt(g1GrainUv - g1CellStep.xy),
  g1GrainAt(g1GrainUv + g1CellStep.yx) - g1GrainAt(g1GrainUv - g1CellStep.yx)
);
vec2 g1SlopeXY = g1Direction * g1Slope + g1GrainSlope * g1Grain;

// Resolve d(view position)/d(product X). Gram-Schmidt against the geometric
// normal gives a unit basis independent of camera, authored UVs or triangle UV handedness.
vec2 g1Dx = dFdx(vG1Mm);
vec2 g1Dy = dFdy(vG1Mm);
float g1Det = g1Dx.x * g1Dy.y - g1Dx.y * g1Dy.x;
vec3 g1T = (dFdx(-vViewPosition) * g1Dy.y - dFdy(-vViewPosition) * g1Dx.y) * sign(g1Det);
g1T -= normal * dot(normal, g1T);
float g1Length = length(g1T);
if (g1Length < 1e-15) {
  vec3 axis = abs(normal.x) < 0.8 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
  g1T = axis - normal * dot(normal, axis);
  g1Length = length(g1T);
}
g1T /= g1Length;
vec3 g1B = cross(normal, g1T);
normal = normalize(normal - g1T * g1SlopeXY.x - g1B * g1SlopeXY.y);
`;

const ANISOTROPY = /* glsl */ `
float g1RadialIblRoughnessScale = 1.0;
#ifdef USE_ANISOTROPY
  // In r162 alphaT is the wider GGX axis. Brush scratches broaden
  // across grooves, so T is radial for circles and perpendicular for lines.
  vec3 g1AnisoT = g1T * g1Direction.x + g1B * g1Direction.y;
  material.anisotropyT = normalize(g1AnisoT - normal * dot(normal, g1AnisoT));
  material.anisotropyB = cross(normal, material.anisotropyT);
  material.anisotropy = g1Anisotropy * g1CentreWeight;
  material.alphaT = mix(pow2(material.roughness), 1.0, pow2(material.anisotropy));
  // Transfer filtered-away radial groove-normal variance into the
  // across-groove GGX width. h=(depth/2)sin(phase) has slope amplitude
  // (depth/2)*cycles/radius and phase-averaged slope variance S²/2.
  float g1RadialSlopeAmplitude = (0.5 * g1Depth) * g1RadialCycles / max(g1Radius, g1Pixel * 0.5);
  float g1UnresolvedRadialSlopeVariance = pow2(g1RadialSlopeAmplitude) * 0.5
    * max(0.0, 1.0 - pow2(g1Filter)) * pow2(g1CentreWeight) * g1RadialBrush;
  if (g1UnresolvedRadialSlopeVariance > 0.0) {
    float g1BaseAlphaT = material.alphaT;
    material.alphaT = min(1.0, sqrt(pow2(material.alphaT) + g1UnresolvedRadialSlopeVariance));
    // Three r162's environment-map anisotropy approximation uses roughness,
    // so preserve its zero-variance result and scale by the GGX area ratio.
    g1RadialIblRoughnessScale = pow(material.alphaT / max(g1BaseAlphaT, 0.0001), 0.25);
  }
#endif
`;

const RADIAL_IBL_ROUGHNESS = /* glsl */ `
#ifdef USE_ANISOTROPY
  material.roughness = min(1.0, material.roughness * g1RadialIblRoughnessScale);
#endif
`;

const VOLUME_ANISOTROPY = /* glsl */ `
#ifdef USE_ANISOTROPY
  // The projected across-groove direction is alphaT's wider GGX axis in Three.js r162.
  material.anisotropyT = normalize(r5BrushT - normal * dot(normal, r5BrushT));
  material.anisotropyB = cross(normal, material.anisotropyT);
  material.anisotropy = g1Anisotropy * r5BrushCentreWeight;
  material.alphaT = mix(pow2(material.roughness), 1.0, pow2(material.anisotropy));
#endif
`;

function after(source: string, chunk: string, code: string): string {
  const anchor = `#include <${chunk}>`;
  if (!source.includes(anchor)) throw new Error(`G1 shader requires Three.js chunk ${chunk}`);
  return source.replace(anchor, `${anchor}\n${code}`);
}

function patinaCoverageCode(source: string, mode: MaterialRecipe["patinaMode"], patternStrength: number): string {
  if (patternStrength >= 1 && mode !== "softCoverage") return source;
  const g1SoftCoverage = `float g1PatinaThreshold = g1Threshold;
float g1PatinaFilter = max(g1BoundarySoftness, fwidth(g1PatinaField));
float g1Mix = g1Coverage > 0.0 ? g1MaterialBlend * smoothstep(g1PatinaThreshold - g1PatinaFilter, g1PatinaThreshold + g1PatinaFilter, g1PatinaField) : 0.0;`;
  const r5SoftCoverage = `float r5PatinaThreshold = r5Threshold;
float r5PatinaFilter = max(r5BoundarySoftness, fwidth(r5CoverageMask));
float r5Mix = r5Coverage > 0.0 ? r5MaterialBlend * smoothstep(r5PatinaThreshold - r5PatinaFilter, r5PatinaThreshold + r5PatinaFilter, r5CoverageMask) : 0.0;`;
  const g1Blend = `float g1PatternEdgeShare = g1PatchContribution >= 0.0 ? 1.0 - g1PatchContribution : 0.6;
float g1PatternlessMix = g1Coverage * mix(1.0, g1Rim, g1Edge * g1PatternEdgeShare);
float g1Mix = mix(g1PatternlessMix, g1Coverage * g1PatinaField, g1PatinaPatternStrength);`;
  const r5Blend = `float r5PatternEdgeShare = r5PatchContribution >= 0.0 ? 1.0 - r5PatchContribution : 0.6;
float r5PatternlessMix = r5Coverage * mix(1.0, r5AxialRim, r5Edge * r5IsCylinder * r5PatternEdgeShare);
float r5Mix = mix(r5PatternlessMix, r5Coverage * r5CoverageMask, r5PatinaPatternStrength);`;
  const g1SoftBlend = `float g1PatinaThreshold = g1Threshold;
float g1PatinaFilter = max(g1BoundarySoftness, fwidth(g1PatinaField));
float g1LegacyPatternMask = smoothstep(g1PatinaThreshold - g1PatinaFilter, g1PatinaThreshold + g1PatinaFilter, g1PatinaField);
float g1PatternEdgeShare = g1PatchContribution >= 0.0 ? 1.0 - g1PatchContribution : 0.6;
float g1EdgePatternMask = smoothstep(g1PatinaThreshold - g1PatinaFilter, g1PatinaThreshold + g1PatinaFilter, g1Rim);
float g1PatternlessMask = mix(g1Coverage, g1EdgePatternMask, g1Edge * g1PatternEdgeShare);
float g1Mix = g1Coverage > 0.0 ? g1MaterialBlend * mix(g1PatternlessMask, g1LegacyPatternMask, g1PatinaPatternStrength) : 0.0;`;
  const r5SoftBlend = `float r5PatinaThreshold = r5Threshold;
float r5PatinaFilter = max(r5BoundarySoftness, fwidth(r5CoverageMask));
float r5LegacyPatternMask = smoothstep(r5PatinaThreshold - r5PatinaFilter, r5PatinaThreshold + r5PatinaFilter, r5CoverageMask);
float r5PatternEdgeShare = r5PatchContribution >= 0.0 ? 1.0 - r5PatchContribution : 0.6;
float r5EdgePatternMask = smoothstep(r5PatinaThreshold - r5PatinaFilter, r5PatinaThreshold + r5PatinaFilter, r5AxialRim);
float r5PatternlessMask = mix(r5Coverage, r5EdgePatternMask, r5Edge * r5IsCylinder * r5PatternEdgeShare);
float r5Mix = r5Coverage > 0.0 ? r5MaterialBlend * mix(r5PatternlessMask, r5LegacyPatternMask, r5PatinaPatternStrength) : 0.0;`;
  if (patternStrength >= 1) {
    return source
      .replace("float g1Mix = g1Coverage * g1PatinaField;", g1SoftCoverage)
      .replace("float r5Mix = r5Coverage * r5CoverageMask;", r5SoftCoverage);
  }
  return source
    .replace("float g1Mix = g1Coverage * g1PatinaField;", mode === "softCoverage" ? g1SoftBlend : g1Blend)
    .replace("float r5Mix = r5Coverage * r5CoverageMask;", mode === "softCoverage" ? r5SoftBlend : r5Blend);
}

/** The shared compiler owns one texture lease, released by the material's owner. */
export function compileMaterial(input: unknown, surface: Pick<MaterialSurface, "halfSizeMm" | "centreMm">, mapping: "planar" | "radial" | "cylinder" | "volume" = "planar", relief?: ReturnType<typeof productRelief>): MeshPhysicalMaterial {
  const recipe = materialRecipeSchema.parse(input);
  const tint = hexToLinear(recipe.baseColour);
  const clean = recipe.conductorF0;
  const tinted = clean ? [clean[0] * tint[0], clean[1] * tint[1], clean[2] * tint[2]] as const : tint;
  const [l, a, b] = linearToOklab(tinted);
  const base = recipe.tone === 0 ? tinted : gamutMapOklab([l + recipe.tone * 0.25, a, b]);
  const field = acquireField(recipe.seed, recipe.patinaFieldModel === "islands", recipe.patinaFieldModel === "connected");
  const patinaThreshold = field.patinaThreshold(recipe.oxideCoverage, recipe.patinaDetail, recipe.patinaMorphology, recipe.patinaFieldModel, recipe.patinaMorphologyScale, recipe.patinaBoundaryRoughness);
  const patinaPatternStrength = recipe.patinaPatternStrength;
  const texture = field.texture;
  const angle = recipe.brushAngle * Math.PI / 180;
  // Negative sentinels preserve the exact existing normalized mask and 60/40
  // edge/patch mixture for stored recipes that do not opt into the new controls.
  const patinaEdgeWidthMm = mapping === "radial" || mapping === "cylinder" ? recipe.patinaEdgeWidthMm ?? -1 : -1;
  const patinaPatchContribution = recipe.patinaPatchContribution ?? -1;
  const radialCycles = radialBrushPeriod(Math.max(0.0001, Math.min(surface.halfSizeMm.x, surface.halfSizeMm.y)), recipe.groovePitch).cycles;
  const radialGrainCells = radialTexturePeriod(Math.max(0.0001, Math.min(surface.halfSizeMm.x, surface.halfSizeMm.y)), recipe.grainSize).angularCells;
  const material = new MeshPhysicalMaterial({
    color: new Color(...base),
    metalness: recipe.metalness,
    roughness: recipe.roughness,
    anisotropy: recipe.brushMode === "off" ? 0 : recipe.anisotropy,
    ior: recipe.ior ?? 1.5,
    // The Lab's Pearl Nickel variant uses the same native thin-film BRDF input
    // over a conductor; other conductors keep the default amount at zero.
    iridescence: recipe.pearlAmount ?? 0,
    iridescenceIOR: recipe.pearlIor ?? 1.3,
    iridescenceThicknessRange: [recipe.pearlThickness ?? 250, recipe.pearlThickness ?? 250],
    clearcoat: recipe.clearcoat,
    clearcoatRoughness: recipe.coatRoughness,
  });
  if (mapping === "volume") {
    const radial = recipe.brushMode === "radial";
    material.anisotropy = radial || recipe.brushMode === "linear" ? recipe.anisotropy : 0;
    const ageing = recipe.oxideCoverage > 0 && (recipe.recessOxidation || recipe.ridgeWear);
    const reliefMap = ageing || recipe.recessShadow ? relief : undefined;
    material.customProgramCacheKey = () => `wincyc-r5-volume-r162-v6-${reliefMap ? "relief-" : ""}${recipe.patinaRoughness !== undefined ? "oxide-roughness-" : ""}${recipe.patinaMode}${patinaPatternStrength < 1 ? "-patina-pattern-v1" : ""}`;
    material.onBeforeCompile = shader => {
      const brushAngle = recipe.brushAngle * Math.PI / 180;
      Object.assign(shader.uniforms, {
        g1Field: { value: texture }, g1IslandField: { value: field.islandTexture }, g1ConnectedField: { value: field.connectedTexture }, g1Oxide: { value: new Color(...hexToLinear(recipe.secondaryColour)) },
        g1Centre: { value: surface.centreMm.clone() }, g1HalfSize: { value: surface.halfSizeMm.clone() },
        ...(reliefMap && {
          reliefMap: { value: reliefMap.texture }, reliefScale: { value: reliefMap.scale },
          recessOxidation: { value: ageing ? recipe.recessOxidation ?? 0 : 0 },
          ridgeWear: { value: ageing ? recipe.ridgeWear ?? 0 : 0 },
          recessShadow: { value: recipe.recessShadow ?? 0 },
        }),
        r5Size: { value: recipe.grainSize }, r5Strength: { value: recipe.grainStrength },
        r5Coverage: { value: recipe.oxideCoverage }, r5Spread: { value: recipe.patinaSpread },
        r5Detail: { value: recipe.patinaDetail }, r5Morphology: { value: recipe.patinaMorphology },
        r5MorphologyScale: { value: recipe.patinaMorphologyScale },
        r5PatinaFieldModel: { value: ({ legacy: 0, organic: 1, islands: 2, connected: 3 } as const)[recipe.patinaFieldModel] },
        r5BoundarySoftness: { value: recipe.patinaBoundarySoftness },
        r5BoundaryRoughness: { value: recipe.patinaBoundaryRoughness },
        r5MaterialBlend: { value: recipe.patinaMaterialBlend },
        r5ReflectanceRetention: { value: recipe.patinaReflectanceRetention },
        ...(recipe.patinaRoughness !== undefined ? { r5OxideRoughness: { value: recipe.patinaRoughness } } : {}),
        r5EdgeWidthMm: { value: patinaEdgeWidthMm }, r5PatchContribution: { value: patinaPatchContribution },
        r5Threshold: { value: patinaThreshold },
        r5MicroRoughness: { value: recipe.microRoughness },
        ...(patinaPatternStrength < 1 ? { r5PatinaPatternStrength: { value: patinaPatternStrength } } : {}),
        r5Edge: { value: recipe.patinaMask === "edge" ? 1 : 0 }, r5IsCylinder: { value: 0 },
        r5OxideOrigin: { value: new Vector3(recipe.oxideOrigin[0], recipe.oxideOrigin[1], 0) },
        r5BrushMode: { value: radial ? 2 : recipe.brushMode === "linear" ? 1 : 0 },
        r5RadialCycles: { value: relief ? radialBrushPeriod(0.5/relief.scale,recipe.groovePitch).cycles : radialCycles },
        g1Anisotropy: { value: material.anisotropy },
        r5BrushPitch: { value: recipe.groovePitch }, r5BrushDepth: { value: recipe.grooveDepth },
        r5BrushOrigin: { value: new Vector3(recipe.brushOrigin[0], recipe.brushOrigin[1], 0) },
        r5BrushAcross: { value: new Vector3(-Math.sin(brushAngle), Math.cos(brushAngle), 0) },
      });
      shader.vertexShader = after(shader.vertexShader, "common", "attribute vec3 g1ProductMm; attribute vec3 g1ProductNormal; varying vec3 vR5Mm, vR5Normal, vR5BrushAcrossView; uniform vec3 r5BrushAcross, r5BrushOrigin; uniform float r5BrushMode;");
      shader.vertexShader = after(shader.vertexShader, "begin_vertex", "vR5Mm = g1ProductMm; vR5Normal = normalize(g1ProductNormal); vR5BrushAcrossView = normalize(mat3(modelViewMatrix) * r5BrushAcross); if (r5BrushMode > 1.5) { vec2 d = vR5Mm.xy - r5BrushOrigin.xy; vR5BrushAcrossView = mat3(modelViewMatrix) * vec3(-d.y, d.x, 0.0) / max(length(modelViewMatrix[0].xyz), 1e-5); }");
      shader.fragmentShader = after(shader.fragmentShader, "common", `
        uniform sampler2D g1Field, g1IslandField, g1ConnectedField; uniform vec2 g1HalfSize, g1Centre; uniform vec3 g1Oxide;
        uniform float g1Anisotropy;
        ${VOLUME_MAPPING_DECLARATIONS}
        ${reliefMap ? reliefShader + "\nuniform float recessShadow;" : ""}
        ${patinaPatternStrength < 1 ? "uniform float r5PatinaPatternStrength;" : ""}
      `);
      shader.fragmentShader = after(shader.fragmentShader, "lights_physical_fragment", `
        float g1RoughnessGrain = r5FieldR(vR5Mm / r5Size, vR5Normal);
        material.roughness = clamp(material.roughness + (g1RoughnessGrain - 0.5) * r5MicroRoughness, 0.053, 1.0);
      `);
      shader.fragmentShader = after(shader.fragmentShader, "normal_fragment_maps", patinaCoverageCode(VOLUME_SURFACE, recipe.patinaMode, patinaPatternStrength));
      shader.fragmentShader = after(shader.fragmentShader, "lights_physical_fragment", `
        ${reliefMap ? `
          float profile = localRelief(vR5Mm, normalize(vR5Normal));
          float worn = ridgeWear * smoothstep(0.04, 0.78, -profile);
          float recessed = recessOxidation * smoothstep(0.04, 0.78, profile);
          r5Mix = mix(r5Mix, 1.0, recessed) * (1.0 - worn);
          material.roughness *= 1.0 - 0.32 * worn;
        ` : ""}
        material.diffuseColor = mix(material.diffuseColor, g1Oxide, r5Mix);
        material.specularColor = mix(material.specularColor, mix(vec3(0.04), material.specularColor, r5ReflectanceRetention), r5Mix);
        ${recipe.patinaRoughness !== undefined ? "material.roughness = mix(material.roughness, r5OxideRoughness, r5Mix);" : ""}
        ${reliefMap ? `
          // Recesses receive less indirect light even when the oxide is brighter than the metal.
          // Model-space cavity shading independent of patina and view direction.
          float cavity = recessShadow * smoothstep(0.005, 0.24, profile);
          float visibility = (1.0 - 0.48 * recessed) * (1.0 - cavity);
          material.diffuseColor *= visibility;
          material.specularColor *= visibility;
        ` : ""}
      `);
      shader.fragmentShader = after(shader.fragmentShader, "lights_physical_fragment", VOLUME_ANISOTROPY);
    };
    material.addEventListener("dispose", field.release);
    return material;
  }
  const uniforms = Object.fromEntries(Object.entries({
    g1Field: texture,
    g1IslandField: field.islandTexture,
    g1ConnectedField: field.connectedTexture,
    g1HalfSize: surface.halfSizeMm.clone(),
    g1Centre: surface.centreMm.clone(),
    g1BrushOrigin: new Vector2(...recipe.brushOrigin),
    g1OxideOrigin: new Vector2(...recipe.oxideOrigin),
    g1Across: new Vector2(-Math.sin(angle), Math.cos(angle)),
    g1Along: new Vector2(Math.cos(angle), Math.sin(angle)),
    g1Oxide: new Color(...hexToLinear(recipe.secondaryColour)),
    g1Threshold: patinaThreshold,
    g1Mode: { off: 0, linear: 1, circular: 2, radial: 3 }[recipe.brushMode],
    g1RadialCycles: radialCycles,
    g1RadialGrainCellCount: radialGrainCells,
    g1Anisotropy: material.anisotropy,
    g1Pitch: recipe.groovePitch,
    g1Depth: recipe.grooveDepth,
    g1GrainSize: recipe.grainSize,
    g1Grain: mapping === "cylinder" ? 0 : recipe.grainStrength,
    g1MicroRoughness: recipe.microRoughness,
    g1Coverage: recipe.oxideCoverage,
    g1Spread: recipe.patinaSpread,
    g1Detail: recipe.patinaDetail,
    g1Morphology: recipe.patinaMorphology,
    g1MorphologyScale: recipe.patinaMorphologyScale,
    g1PatinaFieldModel: ({ legacy: 0, organic: 1, islands: 2, connected: 3 } as const)[recipe.patinaFieldModel],
    g1BoundarySoftness: recipe.patinaBoundarySoftness,
    g1BoundaryRoughness: recipe.patinaBoundaryRoughness,
    g1MaterialBlend: recipe.patinaMaterialBlend,
    g1ReflectanceRetention: recipe.patinaReflectanceRetention,
    g1Edge: recipe.patinaMask === "edge" ? 1 : 0,
    g1EdgeWidthMm: patinaEdgeWidthMm,
    g1PatchContribution: patinaPatchContribution,
  }).map(([name, value]) => [name, { value }]));
  if (recipe.patinaRoughness !== undefined) uniforms.g1OxideRoughness = { value: recipe.patinaRoughness };
  material.customProgramCacheKey = () => `${mapping === "cylinder" ? "wincyc-g1-cylinder-r162-v4" : mapping === "radial" ? "wincyc-g1-radial-r162-v3" : "wincyc-g1-planar-r162-v5"}-${recipe.patinaMode}${patinaPatternStrength < 1 ? "-patina-pattern-v1" : ""}`;
  material.onBeforeCompile = (shader) => {
    const volumeUniforms = mapping === "cylinder" ? {
      r5Size: { value: recipe.grainSize }, r5Strength: { value: recipe.grainStrength },
      r5Coverage: { value: recipe.oxideCoverage }, r5Spread: { value: recipe.patinaSpread },
      r5Detail: { value: recipe.patinaDetail }, r5Morphology: { value: recipe.patinaMorphology },
      r5MorphologyScale: { value: recipe.patinaMorphologyScale },
      r5PatinaFieldModel: { value: ({ legacy: 0, organic: 1, islands: 2, connected: 3 } as const)[recipe.patinaFieldModel] },
      r5BoundarySoftness: { value: recipe.patinaBoundarySoftness },
      r5BoundaryRoughness: { value: recipe.patinaBoundaryRoughness },
      r5MaterialBlend: { value: recipe.patinaMaterialBlend },
      r5ReflectanceRetention: { value: recipe.patinaReflectanceRetention },
      ...(recipe.patinaRoughness !== undefined ? { r5OxideRoughness: { value: recipe.patinaRoughness } } : {}),
      r5EdgeWidthMm: { value: patinaEdgeWidthMm }, r5PatchContribution: { value: patinaPatchContribution },
      r5Threshold: { value: patinaThreshold },
      r5MicroRoughness: { value: recipe.microRoughness },
      r5Edge: { value: recipe.patinaMask === "edge" ? 1 : 0 }, r5IsCylinder: { value: 1 },
      r5OxideOrigin: { value: new Vector3(recipe.oxideOrigin[0], recipe.oxideOrigin[1], 0) },
      r5BrushMode: { value: 0 },
      r5BrushPitch: { value: recipe.groovePitch }, r5BrushDepth: { value: recipe.grooveDepth },
      r5BrushOrigin: { value: new Vector3() },
      r5BrushAcross: { value: new Vector3(-Math.sin(angle), Math.cos(angle), 0) },
    } : {};
    Object.assign(shader.uniforms, uniforms, volumeUniforms,
      ...(patinaPatternStrength < 1 ? [{ g1PatinaPatternStrength: { value: patinaPatternStrength }, r5PatinaPatternStrength: { value: patinaPatternStrength } }] : []));
    shader.vertexShader = after(shader.vertexShader, "common", mapping === "cylinder"
      ? "attribute vec2 g1SurfaceMm; attribute vec3 g1ProductMm; attribute vec3 g1ProductNormal; uniform vec3 r5BrushAcross; varying vec2 vG1Mm; varying vec3 vR5Mm, vR5Normal, vR5BrushAcrossView;"
      : "attribute vec2 g1SurfaceMm; varying vec2 vG1Mm;");
    shader.vertexShader = after(shader.vertexShader, "begin_vertex", mapping === "cylinder"
      ? "vG1Mm = g1SurfaceMm; vR5Mm = g1ProductMm; vR5Normal = normalize(g1ProductNormal); vR5BrushAcrossView = normalize(mat3(modelViewMatrix) * r5BrushAcross);"
      : "vG1Mm = g1SurfaceMm;");
    let fragment = after(shader.fragmentShader, "common", mapping === "cylinder"
      ? `${DECLARATIONS}\n${VOLUME_MAPPING_DECLARATIONS}${patinaPatternStrength < 1 ? "\nuniform float g1PatinaPatternStrength, r5PatinaPatternStrength;" : ""}`
      : `${DECLARATIONS}${patinaPatternStrength < 1 ? "\nuniform float g1PatinaPatternStrength;" : ""}`);
    const microRoughness = mapping !== "cylinder"
      ? `vec2 g1MicroMm = vG1Mm;\nif (g1Mode > 0.5 && g1Mode < 1.5) { vec2 g1MicroDelta = vG1Mm - g1BrushOrigin; g1MicroMm = vec2(dot(g1MicroDelta, g1Along) * 0.125, dot(g1MicroDelta, g1Across)); }\nfloat g1PlanarRoughnessGrain = texture2D(g1Field, g1Lattice(g1MicroMm, g1GrainSize)).r;\nvec2 g1RadialGrainCoord = vec2(g1Radius / (g1GrainSize * 4.0), g1RadialAngle / 6.28318530718 * g1RadialGrainCellCount);\nfloat g1RadialRoughnessGrain = texture2D(g1Field, (g1RadialGrainCoord + 0.5) / 128.0).r;\nfloat g1RoughnessGrain = mix(g1PlanarRoughnessGrain, g1RadialRoughnessGrain, g1RadialBrush * g1RadialCentre);\nmaterial.roughness = clamp(material.roughness + (g1RoughnessGrain - 0.5) * g1MicroRoughness, 0.053, 1.0);`
      : `float g1RoughnessGrain = r5FieldR(vR5Mm / r5Size, vR5Normal);\nmaterial.roughness = clamp(material.roughness + (g1RoughnessGrain - 0.5) * r5MicroRoughness, 0.053, 1.0);`;
    fragment = after(fragment, "lights_physical_fragment", microRoughness);
    if (mapping === "planar" || mapping === "radial") {
      const oxidation = mapping === "radial" ? RADIAL_OXIDATION : OXIDATION;
      fragment = after(fragment, "color_fragment", patinaCoverageCode(oxidation, recipe.patinaMode, patinaPatternStrength));
    }
    // Blend the clean and oxidized BRDF inputs once, not colour and metalness independently.
    // Oxide is an opaque dielectric approximation (IOR 1.5). Roughness stays independent.
    // Keep the stock anisotropic BRDF, including its TBN declaration, off authored UVs.
    fragment = fragment.replace("#include <normal_fragment_begin>", ShaderChunk.normal_fragment_begin.replace(/\bvUv\b/g, "vG1Mm"));
    fragment = after(fragment, "normal_fragment_maps", SURFACE_NORMAL);
    if (mapping === "cylinder") fragment = after(fragment, "normal_fragment_maps", patinaCoverageCode(VOLUME_SURFACE, recipe.patinaMode, patinaPatternStrength));
    const oxideBlend = mapping !== "cylinder" ? `
      material.diffuseColor = mix(material.diffuseColor, g1Oxide, g1Mix);
      material.specularColor = mix(material.specularColor, mix(vec3(0.04), material.specularColor, g1ReflectanceRetention), g1Mix);
      ${recipe.patinaRoughness !== undefined ? "material.roughness = mix(material.roughness, g1OxideRoughness, g1Mix);" : ""}` : `
      material.diffuseColor = mix(material.diffuseColor, g1Oxide, r5Mix);
      material.specularColor = mix(material.specularColor, mix(vec3(0.04), material.specularColor, r5ReflectanceRetention), r5Mix);
      ${recipe.patinaRoughness !== undefined ? "material.roughness = mix(material.roughness, r5OxideRoughness, r5Mix);" : ""}`;
    fragment = after(fragment, "lights_physical_fragment", `${oxideBlend}\n${ANISOTROPY}`);
    fragment = after(fragment, "lights_fragment_begin", RADIAL_IBL_ROUGHNESS);
    shader.fragmentShader = fragment;
  };
    material.addEventListener("dispose", field.release);
  return material;
}
