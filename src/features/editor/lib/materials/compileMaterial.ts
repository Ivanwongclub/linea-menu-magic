import { Color, MeshPhysicalMaterial, ShaderChunk, Vector2 } from "three";
import { gamutMapOklab, hexToLinear, linearToOklab } from "./colour.ts";
import { acquireField } from "./fieldTexture.ts";
import { materialRecipeSchema } from "./recipe.ts";
import type { MaterialSurface } from "./surfaceFrame.ts";

const DECLARATIONS = /* glsl */ `
varying vec2 vG1Mm;
uniform sampler2D g1Field;
uniform vec2 g1HalfSize, g1Centre, g1BrushOrigin, g1OxideOrigin, g1Across;
uniform vec3 g1Oxide;
uniform float g1Mode, g1Anisotropy, g1Pitch, g1Depth, g1GrainSize, g1Grain,
              g1Coverage, g1Spread, g1Edge;

vec2 g1Lattice(vec2 mm, float cellMm) {
  return (mm / cellMm + 0.5) / 128.0;
}
float g1GrainAt(vec2 uv) {
  return texture2D(g1Field, uv).r;
}
`;

const OXIDATION = /* glsl */ `
vec2 g1OxideUv = g1Lattice(vG1Mm - g1OxideOrigin, 0.2 + 3.0 * g1Spread);
float g1Patch = texture2D(g1Field, g1OxideUv).g;
vec2 g1EdgeXY = abs(vG1Mm - g1Centre) / g1HalfSize;
float g1Rim = saturate((max(g1EdgeXY.x, g1EdgeXY.y) - 0.65) / 0.35);
float g1Mix = g1Coverage * mix(g1Patch, 0.6 * g1Rim + 0.4 * g1Patch, g1Edge);
// Keep clean conductor inputs intact until the physical material is assembled.
`;

const SURFACE_NORMAL = /* glsl */ `
vec2 g1BrushMm = vG1Mm - g1BrushOrigin;
float g1Radius = length(g1BrushMm);
float g1Circular = step(1.5, g1Mode);
float g1Distance = mix(dot(g1BrushMm, g1Across), g1Radius, g1Circular);
float g1Pixel = max(length(dFdx(vG1Mm)), length(dFdy(vG1Mm)));
float g1CentreWeight = mix(1.0, smoothstep(0.0, max(g1Pixel * 2.0, 0.0001), g1Radius), g1Circular);
vec2 g1Radial = g1Radius > 0.000001 ? g1BrushMm / g1Radius : vec2(1.0, 0.0);
vec2 g1Direction = mix(g1Across, g1Radial, g1Circular);
float g1CyclesPerPixel = mix(g1Pixel, fwidth(g1Distance), g1CentreWeight) / g1Pitch;
float g1Filter = 1.0 - smoothstep(0.3, 0.5, g1CyclesPerPixel);
float g1Frequency = 6.28318530718 / g1Pitch;
float g1Slope = step(0.5, g1Mode) * g1CentreWeight * g1Filter
  * cos(g1Distance * g1Frequency) * (0.5 * g1Depth) * g1Frequency;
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
#ifdef USE_ANISOTROPY
  // In r162 alphaT is the wider GGX axis. Brush scratches broaden
  // across grooves, so T is radial for circles and perpendicular for lines.
  vec3 g1AnisoT = g1T * g1Direction.x + g1B * g1Direction.y;
  material.anisotropyT = normalize(g1AnisoT - normal * dot(normal, g1AnisoT));
  material.anisotropyB = cross(normal, material.anisotropyT);
  material.anisotropy = g1Anisotropy * g1CentreWeight;
  material.alphaT = mix(pow2(material.roughness), 1.0, pow2(material.anisotropy));
#endif
`;

function after(source: string, chunk: string, code: string): string {
  const anchor = `#include <${chunk}>`;
  if (!source.includes(anchor)) throw new Error(`G1 shader requires Three.js chunk ${chunk}`);
  return source.replace(anchor, `${anchor}\n${code}`);
}

/** The shared compiler owns one texture lease, released by the material's owner. */
export function compileMaterial(input: unknown, surface: Pick<MaterialSurface, "halfSizeMm" | "centreMm">, mapping: "planar" | "volume" = "planar"): MeshPhysicalMaterial {
  const recipe = materialRecipeSchema.parse(input);
  const tint = hexToLinear(recipe.baseColour);
  const clean = recipe.conductorF0;
  const tinted = clean ? [clean[0] * tint[0], clean[1] * tint[1], clean[2] * tint[2]] as const : tint;
  const [l, a, b] = linearToOklab(tinted);
  const base = recipe.tone === 0 ? tinted : gamutMapOklab([l + recipe.tone * 0.25, a, b]);
  const texture = acquireField(recipe.seed);
  const angle = recipe.brushAngle * Math.PI / 180;
  const material = new MeshPhysicalMaterial({
    color: new Color(...base),
    metalness: recipe.metalness,
    roughness: recipe.roughness,
    anisotropy: recipe.brushMode === "off" ? 0 : recipe.anisotropy,
    ior: recipe.ior ?? 1.5,
    iridescence: recipe.metalness < 1 ? (recipe.pearlAmount ?? 0) : 0,
    iridescenceIOR: recipe.pearlIor ?? 1.3,
    iridescenceThicknessRange: [recipe.pearlThickness ?? 250, recipe.pearlThickness ?? 250],
    clearcoat: recipe.clearcoat,
    clearcoatRoughness: recipe.coatRoughness,
  });
  if (mapping === "volume") {
    material.anisotropy = 0;
    material.customProgramCacheKey = () => "wincyc-r5-volume-r162-v1";
    material.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, { r5Field: { value: texture.texture }, r5Size: { value: recipe.grainSize }, r5Strength: { value: recipe.grainStrength } });
      shader.vertexShader = after(shader.vertexShader, "common", "attribute vec3 g1ProductMm; varying vec3 vR5Mm;");
      shader.vertexShader = after(shader.vertexShader, "begin_vertex", "vR5Mm = g1ProductMm;");
      shader.fragmentShader = after(shader.fragmentShader, "common", `
        varying vec3 vR5Mm; uniform sampler2D r5Field; uniform float r5Size, r5Strength;
      `);
      shader.fragmentShader = after(shader.fragmentShader, "normal_fragment_maps", `
        vec3 p = vR5Mm / r5Size;
        float footprint = max(length(dFdx(p)), length(dFdy(p)));
        float fade = 1.0 - smoothstep(0.25, 0.5, footprint);
        float h = (texture2D(r5Field, (p.xy + 0.5)/128.0).r + texture2D(r5Field, (p.yz + 0.5)/128.0).r + texture2D(r5Field, (p.zx + 0.5)/128.0).r)/3.0;
        vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition);
        vec3 rx = cross(dy, normal), ry = cross(normal, dx);
        float det = dot(dx, rx);
        if (abs(det) > 1e-12) normal = normalize(normal - sign(det) * (rx*dFdx(h) + ry*dFdy(h)) / abs(det) * r5Size * r5Strength * fade);
      `);
    };
    material.addEventListener("dispose", texture.release);
    return material;
  }
  const uniforms = Object.fromEntries(Object.entries({
    g1Field: texture.texture,
    g1HalfSize: surface.halfSizeMm.clone(),
    g1Centre: surface.centreMm.clone(),
    g1BrushOrigin: new Vector2(...recipe.brushOrigin),
    g1OxideOrigin: new Vector2(...recipe.oxideOrigin),
    g1Across: new Vector2(-Math.sin(angle), Math.cos(angle)),
    g1Oxide: new Color(...hexToLinear(recipe.secondaryColour)),
    g1Mode: { off: 0, linear: 1, circular: 2 }[recipe.brushMode],
    g1Anisotropy: material.anisotropy,
    g1Pitch: recipe.groovePitch,
    g1Depth: recipe.grooveDepth,
    g1GrainSize: recipe.grainSize,
    g1Grain: recipe.grainStrength,
    g1Coverage: recipe.oxideCoverage,
    g1Spread: recipe.patinaSpread,
    g1Edge: recipe.patinaMask === "edge" ? 1 : 0,
  }).map(([name, value]) => [name, { value }]));
  material.customProgramCacheKey = () => "wincyc-g1-planar-r162-v2";
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = after(shader.vertexShader, "common", "attribute vec2 g1SurfaceMm; varying vec2 vG1Mm;");
    shader.vertexShader = after(shader.vertexShader, "begin_vertex", "vG1Mm = g1SurfaceMm;");
    let fragment = after(shader.fragmentShader, "common", DECLARATIONS);
    fragment = after(fragment, "color_fragment", OXIDATION);
    // Blend the clean and oxidized BRDF inputs once, not colour and metalness independently.
    // Oxide is an opaque dielectric approximation (IOR 1.5). Roughness stays independent.
    // Keep the stock anisotropic BRDF, including its TBN declaration, off authored UVs.
    fragment = fragment.replace("#include <normal_fragment_begin>", ShaderChunk.normal_fragment_begin.replace(/\bvUv\b/g, "vG1Mm"));
    fragment = after(fragment, "normal_fragment_maps", SURFACE_NORMAL);
    shader.fragmentShader = after(fragment, "lights_physical_fragment", `
      material.diffuseColor = mix(material.diffuseColor, g1Oxide, g1Mix);
      material.specularColor = mix(material.specularColor, vec3(0.04), g1Mix);
      ${ANISOTROPY}
    `);
  };
  material.addEventListener("dispose", texture.release);
  return material;
}
