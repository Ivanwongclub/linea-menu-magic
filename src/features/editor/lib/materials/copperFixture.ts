import { Float32BufferAttribute, Shape, ShapeGeometry } from "three";
import { derivePlatedMaterial, METAL_F0 } from "../../../finishes/metalReflectance.ts";
import type { FinishMaterialInput } from "../finishMaterial";
import { materialAssignmentSchema, type MaterialRecipe } from "./recipe.ts";

export const COPPER_CODE = "CYC-0031";
export const COPPER_TITLE = "HP CIRCLE BRUSHED ANTI COPPER";
export const COPPER_F0 = METAL_F0.copper;
export const COPPER_CHART = "#23130F";

export const COPPER_RECIPE: MaterialRecipe = {
  schemaVersion: 1,
  baseColour: "#FFFFFF",
  conductorF0: [...COPPER_F0],
  secondaryColour: COPPER_CHART,
  tone: 0,
  metalness: 1,
  roughness: 0.4,
  anisotropy: 0.75,
  brushMode: "circular",
  brushAngle: 0,
  brushOrigin: [0, 0],
  groovePitch: 0.08,
  grooveDepth: 0.003,
  grainSize: 0.12,
  grainStrength: 0.2,
  microRoughness: 0,
  oxideCoverage: 0.2,
  patinaMode: "linearBlend",
  oxideOrigin: [0, 0],
  patinaSpread: 0.3,
  patinaMorphology: 0,
  patinaMask: "edge",
  clearcoat: 0,
  coatRoughness: 0.15,
  seed: 31,
};

export const COPPER_STANDARD = materialAssignmentSchema.parse({
  kind: "standard", cycCode: COPPER_CODE, finishId: "g1:copper-calibration", recipe: COPPER_RECIPE,
});

export const COPPER_LEGACY: FinishMaterialInput = {
  ...derivePlatedMaterial({ base_family: "ANTI_COPPER", surface: "CIRCLE_BRUSHED", tone: null, effect: null, tint: null }),
  hex_approx: COPPER_CHART,
  surface: { code: "CIRCLE_BRUSHED", name: "Circle brushed", name_zh_hant: null, name_zh_hans: null },
};

/** Flat asymmetric coupon in millimetres, with mirrored, swapped authored UV axes. */
export function copperCoupon() {
  const shape = new Shape();
  shape.moveTo(-15, -9);
  shape.lineTo(9, -9);
  shape.quadraticCurveTo(15, -9, 15, -3);
  shape.lineTo(15, 5.5);
  shape.lineTo(11, 9);
  shape.lineTo(-12, 9);
  shape.quadraticCurveTo(-15, 9, -15, 6);
  shape.closePath();
  const geometry = new ShapeGeometry(shape, 24);
  const uv = geometry.getAttribute("uv");
  const pos = geometry.getAttribute("position");
  const occlusion = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, 0.5 - pos.getY(i) / 18, 0.5 + pos.getX(i) / 30);
    // The coupon has no cavities. Keep the legacy AO input at its open-face value.
    occlusion[i] = 0;
  }
  geometry.setAttribute("occlusion", new Float32BufferAttribute(occlusion, 1));
  return geometry;
}
