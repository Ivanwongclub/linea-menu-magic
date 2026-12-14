import assert from "node:assert/strict";
import test from "node:test";
import { calibrationLightPosition, DEFAULT_LIGHT_ELEVATION } from "../../../src/features/editor/pages/calibrationLighting.ts";
import { BALANCED_CALIBRATION_STUDIO, DIRECTIONAL_INSPECTION_STUDIO, STUDIO } from "../../../src/features/editor/lib/studioEnvironment.ts";

test("the default inspection light preserves the original direction vector", () => {
  const position = calibrationLightPosition(0, DEFAULT_LIGHT_ELEVATION);
  assert.ok(Math.abs(position[0] - 25) < 1e-12);
  assert.ok(Math.abs(position[1]) < 1e-12);
  assert.ok(Math.abs(position[2] - 37) < 1e-12);
});

test("azimuth rotates around the sample while elevation changes its height at constant radius", () => {
  const low = calibrationLightPosition(0, 15);
  const quarterTurn = calibrationLightPosition(90, 15);
  const high = calibrationLightPosition(0, 75);
  assert.ok(Math.abs(low[1]) < 1e-12);
  assert.ok(Math.abs(quarterTurn[0]) < 1e-12);
  assert.ok(quarterTurn[1] > 0);
  assert.ok(high[2] > low[2]);
  for (const position of [low, quarterTurn, high]) assert.ok(Math.abs(Math.hypot(...position) - Math.hypot(25, 37)) < 1e-12);
});

test("directional inspection keeps a neutral environment floor for metallic curved geometry", () => {
  assert.ok(DIRECTIONAL_INSPECTION_STUDIO.surround > BALANCED_CALIBRATION_STUDIO.surround);
  for (const key of ["key", "fill", "rim"]) {
    assert.ok(DIRECTIONAL_INSPECTION_STUDIO[key].intensity > 0);
    assert.ok(DIRECTIONAL_INSPECTION_STUDIO[key].intensity < STUDIO[key].intensity);
  }
});

test("neutral finish-match environment uses shared moderated broad key lights", () => {
  assert.ok(BALANCED_CALIBRATION_STUDIO.surround > STUDIO.surround);
  for (const key of ["key", "fill", "rim"]) {
    assert.ok(BALANCED_CALIBRATION_STUDIO[key].intensity > 0);
    assert.ok(BALANCED_CALIBRATION_STUDIO[key].intensity < STUDIO[key].intensity);
    assert.ok(BALANCED_CALIBRATION_STUDIO[key].widthDeg > STUDIO[key].widthDeg);
  }
});
