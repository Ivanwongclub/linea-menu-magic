/**
 * One shader-patch composer for the studio material (E1 §6 R7). Every patch
 * goes through here, so `onBeforeCompile` is written once and the program
 * cache key is derived from the features actually enabled — two patches on one
 * material can no longer collide on the hook or share a wrong cached program.
 *
 * Patches:
 *   twoTone  antique buffed / oxide mix by baked occlusion (3c R2, 3e R2).
 *   brush    per-fragment anisotropy tangent (Phase 5 R5): linear along the
 *            face frame's X for BRUSHED, radial about the face centre for
 *            CIRCLE_BRUSHED. three derives the tangent from screen-space UV
 *            derivatives, which is constant per triangle — that is what made
 *            brushed metal read as a fan of flat facets.
 */
import * as THREE from "three";
import { oxideColor, twoToneFragmentChunks, twoToneVertexChunks } from "./twoTone.ts";
import { gradientShaderPatch } from "./gradientShader.ts";
import type { ColourGradient, GradientBounds, GradientPaint } from "./gradient.ts";
import { contourShader } from "./zoneContour.ts";
import type { ZoneContour, ZonePlane } from "./zones.ts";

export type BrushKind = "linear" | "radial";

/** How many zones one part can carry (Phase 6b R2). */
export const MAX_ZONES = 8;

export interface ZoneStyle {
  contour?: ZoneContour;
  reliefPreview?: "emboss" | "deboss" | "split";
  colorHex: string;
  metalness: number;
  roughness: number;
  /** Linear coverage for the selected surface region; absent means opaque. */
  opacity?: number;
  /** Optional zone dielectric IOR; absent keeps the material's effective IOR. */
  ior?: number;
  /** Optional zone coating layer; absent keeps the material's effective clearcoat. */
  clearcoat?: number;
  clearcoatRoughness?: number;
  /** Colour-only zones inherit each mesh's physical material. */
  preserveMaterial?: boolean;
  preserveColour?: boolean;
  gradient?: ColourGradient;
  /** Classify plane regions at the actual surface point, even on coarse triangles. */
  plane?: ZonePlane;
}

export interface ShaderPatchOptions {
  twoTone?: boolean;
  /** The finish's oxide colour, as stored; absent falls back to the 3c oxide. */
  twoToneOxideHex?: string | null;
  brush?: BrushKind | null;
  /** Phase 6b R2: one appearance per zone slot, masked per face by the `zoneIndex` attribute. */
  zones?: ZoneStyle[] | null;
  gradient?: GradientPaint;
  gradientBounds?: GradientBounds;
}

type Shader = { vertexShader: string; fragmentShader: string; uniforms: Record<string, { value: unknown }> };

/** `#include <x>` → the include plus `code`. */
export function after(source: string, include: string, code: string): string {
  return source.replace(`#include <${include}>`, `#include <${include}>\n${code}`);
}

const BRUSH_DIRECTION: Record<BrushKind, string> = {
  linear: "vec3( 1.0, 0.0, 0.0 )",
  radial: "vec3( vBrushWorld.xy, 0.0 )",
};

function brushPatch(shader: Shader, kind: BrushKind): void {
  shader.vertexShader = after(shader.vertexShader, "common", "varying vec3 vBrushWorld;");
  shader.vertexShader = after(shader.vertexShader, "project_vertex", "\tvBrushWorld = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;");
  shader.fragmentShader = after(shader.fragmentShader, "common", "varying vec3 vBrushWorld;");
  // The face frame is world space here: the part is centred on the origin with
  // its decorated face on +Z, and the relief meshes are its siblings.
  shader.fragmentShader = after(
    shader.fragmentShader,
    "normal_fragment_begin",
    `#ifdef USE_ANISOTROPY
	{
		vec3 brushDir = ${BRUSH_DIRECTION[kind]};
		if ( dot( brushDir, brushDir ) < 1e-8 ) brushDir = vec3( 1.0, 0.0, 0.0 );
		vec3 brushT = ( viewMatrix * vec4( normalize( brushDir ), 0.0 ) ).xyz;
		brushT = brushT - normal * dot( normal, brushT );
		if ( dot( brushT, brushT ) < 1e-8 ) {
			brushT = ( viewMatrix * vec4( 0.0, 0.0, 1.0, 0.0 ) ).xyz;
			brushT = brushT - normal * dot( normal, brushT );
		}
		brushT = normalize( brushT );
		tbn[ 0 ] = brushT;
		tbn[ 1 ] = cross( normal, brushT );
	}
#endif`,
  );
}

/**
 * Zones (R2): the part keeps one material and one draw call; the face's own
 * zone slot picks the colour, metalness and roughness out of a small uniform
 * array. Part/brush slots come from the face attribute; planes classify the
 * fragment's model-frame position. The later matching region wins, without
 * cutting the source geometry.
 *
 * The lookup is a constant-bounds loop rather than a dynamic index: GLSL ES 1
 * only allows uniform arrays to be indexed by constant expressions, and a
 * loop counter is one.
 */
export function zonePatch(shader: Shader, zones: ZoneStyle[]): void {
  const uniforms = shader.uniforms as Record<string, { value: unknown }>;
  uniforms.zoneColor = { value: zones.map((z) => new THREE.Color(z.colorHex)) };
  uniforms.zoneMetalness = { value: zones.map((z) => z.metalness) };
  uniforms.zoneRoughness = { value: zones.map((z) => z.roughness) };
  uniforms.zoneOpacity = { value: zones.map((z) => z.opacity ?? 1) };
  uniforms.zoneIor = { value: zones.map((z) => z.ior ?? 1.5) };
  uniforms.zoneHasIor = { value: zones.map((z) => z.ior === undefined ? 0 : 1) };
  uniforms.zoneClearcoat = { value: zones.map((z) => z.clearcoat ?? 0) };
  uniforms.zoneClearcoatRoughness = { value: zones.map((z) => z.clearcoatRoughness ?? 0) };
  uniforms.zoneHasClearcoat = { value: zones.map((z) => z.clearcoat === undefined ? 0 : 1) };
  uniforms.zonePreserveMaterial = { value: zones.map((z) => z.preserveMaterial ? 1 : 0) };
  uniforms.zonePreserveColour = { value: zones.map(z => z.preserveColour ? 1 : 0) };
  uniforms.zoneRelief = { value: zones.map(z => z.reliefPreview === "split" ? -2 : z.reliefPreview === "deboss" ? -1 : z.reliefPreview === "emboss" ? 1 : 0) };
  uniforms.zoneIsPlane = { value: zones.map(z => z.plane ? 1 : 0) };
  uniforms.zonePlane = { value: zones.map(z => {
    const side = z.plane?.side === "below" ? -1 : 1;
    return new THREE.Vector4(z.plane?.axis === "x" ? side : 0, z.plane?.axis === "y" ? side : 0, z.plane?.axis === "z" ? side : 0, -(z.plane?.at_mm ?? 0) * side);
  }) };
  shader.vertexShader = after(shader.vertexShader, "common", "attribute float zoneIndex;\nvarying float vZoneIndex;\nvarying vec3 vWincycZoneWorld;");
  shader.vertexShader = after(shader.vertexShader, "begin_vertex", "\tvZoneIndex = zoneIndex;");
  shader.vertexShader = after(shader.vertexShader, "project_vertex", "vWincycZoneWorld = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;");
  const contours = zones.map((z,i) => z.contour ? contourShader(z.contour, "outline"+i, uniforms) : "").filter(Boolean).join("\n");
  const declarations = `${contours}
uniform vec3 zoneColor[ ${zones.length} ];
uniform float zoneMetalness[ ${zones.length} ];
uniform float zoneRoughness[ ${zones.length} ];
uniform float zoneOpacity[ ${zones.length} ];
uniform float zoneIor[ ${zones.length} ];
uniform float zoneHasIor[ ${zones.length} ];
uniform float zoneClearcoat[ ${zones.length} ];
uniform float zoneClearcoatRoughness[ ${zones.length} ];
uniform float zoneHasClearcoat[ ${zones.length} ];
uniform float zonePreserveMaterial[ ${zones.length} ];
uniform float zonePreserveColour[ ${zones.length} ];
uniform float zoneRelief[ ${zones.length} ];
uniform float zoneIsPlane[ ${zones.length} ];
uniform vec4 zonePlane[ ${zones.length} ];
varying float vZoneIndex;
varying vec3 vWincycZoneWorld;`;
  shader.fragmentShader = after(shader.fragmentShader, "common", declarations);
  // The slot is constant across a face, but it arrives as an interpolated
  // varying: 1.0 can land as 0.99999 and truncate to nothing, which speckles a
  // zone's edge. Round it instead of truncating.
  const pick = (target: string, source: string, physical = false) => `	if ( wincycZoneSlot > 0.5 ) {
		for ( int zone = 0; zone < ${zones.length}; zone ++ ) {
			if ( zone == int( wincycZoneSlot + 0.5 ) - 1 && ${physical ? "zonePreserveMaterial" : "zonePreserveColour"}[ zone ] < 0.5 ) ${target} = ${source}[ zone ];
		}
	}`;
  const masks = contours ? zones.map((z,i) => {
    const clip = z.contour ? " && outline"+i+"(vWincycZoneWorld)" : "";
    return `if (mod(floor((vZoneIndex + 0.5) / ${1<<i}.0), 2.0) > 0.5${clip}) wincycZoneSlot = ${i+1}.0;`;
  }).join("\n") : "";
  const planeSlots = `float wincycZoneSlot = ${masks ? "0.0" : "vZoneIndex"};
${masks}
for ( int zone = 0; zone < ${zones.length}; zone ++ ) {
  if ( zoneIsPlane[ zone ] > 0.5 && dot( vec4( vWincycZoneWorld, 1.0 ), zonePlane[ zone ] ) >= 0.0 && float( zone + 1 ) > wincycZoneSlot ) wincycZoneSlot = float( zone + 1 );
}`;
  shader.fragmentShader = after(shader.fragmentShader, "color_fragment", planeSlots + "\n" + pick("diffuseColor.rgb", "zoneColor") + `
if ( wincycZoneSlot > 0.5 ) {
	for ( int zone = 0; zone < ${zones.length}; zone ++ ) {
		if ( zone == int( wincycZoneSlot + 0.5 ) - 1 ) diffuseColor.a *= zoneOpacity[ zone ];
	}
}`);
  // Derive a screen-antialiased shoulder from the same signed plane as the colour mask.
  shader.fragmentShader = after(shader.fragmentShader, "roughnessmap_fragment", `
float wincShade = 1.0;
for ( int zone = 0; zone < ${zones.length}; zone ++ ) {
  float d = dot(vec4(vWincycZoneWorld, 1.0), zonePlane[zone]);
  float w = max(0.08, 1.6 * fwidth(d));
  float mode = zoneRelief[zone];
  float edge = 1.0 - smoothstep(0.0, w, abs(d));
  float side = smoothstep(-w, w, d);
  float light = dot(vec2(dFdx(d), dFdy(d)), vec2(-0.45, 0.89)) / w;
  if (abs(mode) > 0.5 && wincycZoneSlot <= float(zone+1) && (d > -w || mode < -1.5)) {
    float level = mix(mode < -1.5 ? 1.0 : 0.0, sign(mode), side);
    wincShade = max(0.22, 1.0 + min(level,0.0)*0.34 + max(level,0.0)*0.14
      - edge*(0.28 + sign(mode)*light*1.25));
  }
}
diffuseColor.rgb *= wincShade;
roughnessFactor = clamp(roughnessFactor + (1.0-wincShade)*0.18, 0.0, 1.0);`);
  shader.fragmentShader = after(shader.fragmentShader, "roughnessmap_fragment", pick("roughnessFactor", "zoneRoughness", true));
  shader.fragmentShader = after(shader.fragmentShader, "metalnessmap_fragment", pick("metalnessFactor", "zoneMetalness", true));
  shader.fragmentShader = after(shader.fragmentShader, "lights_physical_fragment", `
if ( wincycZoneSlot > 0.5 ) {
	for ( int zone = 0; zone < ${zones.length}; zone ++ ) {
		if ( zone == int( wincycZoneSlot + 0.5 ) - 1 && zoneHasIor[ zone ] > 0.5 ) {
			material.ior = zoneIor[ zone ];
			float wincycSpecularIntensityFactor = 1.0;
			vec3 wincycSpecularColorFactor = vec3( 1.0 );
			#ifdef USE_SPECULAR
				wincycSpecularIntensityFactor = specularIntensity;
				wincycSpecularColorFactor = specularColor;
				#ifdef USE_SPECULAR_COLORMAP
					wincycSpecularColorFactor *= texture2D( specularColorMap, vSpecularColorMapUv ).rgb;
				#endif
				#ifdef USE_SPECULAR_INTENSITYMAP
					wincycSpecularIntensityFactor *= texture2D( specularIntensityMap, vSpecularIntensityMapUv ).a;
				#endif
			#endif
			// Three r162 omits USE_SPECULAR for the default dielectric (white F0 tint,
			// intensity 1). IOR still controls that path's F0, so recalculate it in
			// both the default and explicitly tinted branches.
			material.specularColor = mix( min( pow2( ( material.ior - 1.0 ) / ( material.ior + 1.0 ) ) * wincycSpecularColorFactor, vec3( 1.0 ) ) * wincycSpecularIntensityFactor, diffuseColor.rgb, metalnessFactor );
		}
	}
}`);
  shader.fragmentShader = after(shader.fragmentShader, "lights_physical_fragment", `
#ifdef USE_CLEARCOAT
if ( wincycZoneSlot > 0.5 ) {
	for ( int zone = 0; zone < ${zones.length}; zone ++ ) {
		if ( zone == int( wincycZoneSlot + 0.5 ) - 1 && zoneHasClearcoat[ zone ] > 0.5 ) {
			material.clearcoat = saturate( zoneClearcoat[ zone ] );
			material.clearcoatRoughness = max( zoneClearcoatRoughness[ zone ], 0.0525 );
			material.clearcoatRoughness += geometryRoughness;
			material.clearcoatRoughness = min( material.clearcoatRoughness, 1.0 );
		}
	}
}
#endif`);
}

/**
 * Applies the enabled patches to `material` and records them in `userData`,
 * so `clonePatched` can give a derived material (a recess floor, a wall) the
 * same appearance.
 */
export function applyShaderPatches(material: THREE.MeshPhysicalMaterial, options: ShaderPatchOptions): void {
  const twoTone = !!options.twoTone;
  const brush = options.brush ?? null;
  const zones = options.zones?.length ? options.zones.slice(0, MAX_ZONES) : null;
  const hasPositiveZoneClearcoat = !!zones?.some(zone => Number.isFinite(zone.clearcoat) && (zone.clearcoat as number) > 0);
  const ownsClearcoatDefine = material.userData.wincycZoneClearcoatDefine === true;
  if (hasPositiveZoneClearcoat && !material.defines?.USE_CLEARCOAT) {
    material.defines = { ...material.defines, USE_CLEARCOAT: "" };
    material.userData.wincycZoneClearcoatDefine = true;
    material.needsUpdate = true;
  } else if (!hasPositiveZoneClearcoat && ownsClearcoatDefine) {
    const defines = { ...material.defines };
    delete defines.USE_CLEARCOAT;
    material.defines = Object.keys(defines).length ? defines : undefined;
    material.userData.wincycZoneClearcoatDefine = false;
    material.needsUpdate = true;
  }
  const priorBlend = material.userData.wincycOriginalBlend as { transparent: boolean; depthWrite: boolean } | undefined;
  const originalBlend = priorBlend ?? { transparent: material.transparent, depthWrite: material.depthWrite };
  material.userData = { ...material.userData, wincycOriginalBlend: originalBlend };
  const hasTranslucentZone = !!zones?.some(zone => Number.isFinite(zone.opacity) && (zone.opacity as number) < 1);
  material.transparent = originalBlend.transparent || hasTranslucentZone;
  material.depthWrite = hasTranslucentZone ? false : originalBlend.depthWrite;
  material.userData = { ...material.userData, shaderPatch: options };
  const hasGradient = !!options.gradient || !!zones?.some(zone => zone.gradient);
  const features = [twoTone ? "two-tone" : null, brush ? `brush-${brush}` : null, zones ? `zones-${zones.length}` : null, hasPositiveZoneClearcoat ? "zone-clearcoat" : null, options.gradient ? "gradient" : null, zones?.some(zone => zone.gradient) ? `zone-gradients-${zones.map(zone => zone.gradient ? 1 : 0).join("")}` : null, hasGradient && zones ? `gradient-masks-${zones.map(zone => zone.preserveColour ? 1 : 0).join("")}` : null].filter(Boolean) as string[];
  if (features.length === 0) {
    material.onBeforeCompile = () => undefined;
    material.customProgramCacheKey = () => "wincyc:plain";
    return;
  }
  material.onBeforeCompile = (shader) => {
    if (twoTone) {
      twoToneVertexChunks(shader as Shader);
      twoToneFragmentChunks(shader as Shader, oxideColor(material, options.twoToneOxideHex));
    }
    if (brush) brushPatch(shader as Shader, brush);
    if (zones) zonePatch(shader as Shader, zones);
    gradientShaderPatch(shader as Shader, options.gradient, zones, options.gradientBounds ?? [-0.5, -0.5, 0.5, 0.5]);
  };
  if (zones?.some(z => z.contour)) features.push("outline-" + zones.map(z => z.contour?.points.length ?? 0).join("-"));
  material.customProgramCacheKey = () => `wincyc:${features.join("+")}`;
}

/** A copy of the studio material — same appearance, caller's own flags (stencil, side). */
export function clonePatched(material: THREE.MeshPhysicalMaterial): THREE.MeshPhysicalMaterial {
  const clone = material.clone();
  const options = material.userData?.shaderPatch as ShaderPatchOptions | undefined;
  if (options) applyShaderPatches(clone, options);
  return clone;
}

/** Which brush the finish's surface axis asks for; null when it isn't anisotropic at all (R5). */
export function brushForSurface(surfaceCode: string | undefined | null, anisotropy: number): BrushKind | null {
  if (!(anisotropy > 0)) return null;
  return surfaceCode === "CIRCLE_BRUSHED" ? "radial" : "linear";
}
