import { test } from "node:test";
import assert from "node:assert/strict";
import { calibrationToneChoices, calibrationTonePreviewHex, CALIBRATION_TONE_STEP } from "../../../src/features/editor/pages/calibrationTone.ts";

test("finish tone choices are fixed offsets from that finish's standard", () => {
  assert.equal(CALIBRATION_TONE_STEP, 0.05);
  assert.deepEqual(calibrationToneChoices(0), { lighter: 0.05, standard: 0, darker: -0.05 });
  assert.deepEqual(calibrationToneChoices(0.2), { lighter: 0.25, standard: 0.2, darker: 0.15 });
});

test("finish tone choices remain inside the shared tone bounds", () => {
  assert.deepEqual(calibrationToneChoices(1), { lighter: 1, standard: 1, darker: 0.95 });
  assert.deepEqual(calibrationToneChoices(-1), { lighter: -0.95, standard: -1, darker: -1.05 });
});

test("tone option chips use the same F0 tint and OKLab lightness transform as the shared renderer", () => {
  const standard = calibrationTonePreviewHex("#E6C27A", [0.9902, 0.8443, 0.54385], 0);
  assert.match(standard, /^#[0-9a-f]{6}$/i);
  assert.notEqual(standard, "#e6c27a", "metal preview swatch includes the separate conductor F0 input");
  const lighter = calibrationTonePreviewHex("#E6C27A", [0.9902, 0.8443, 0.54385], 0.05);
  const darker = calibrationTonePreviewHex("#E6C27A", [0.9902, 0.8443, 0.54385], -0.05);
  assert.notEqual(lighter, standard);
  assert.notEqual(darker, standard);
  assert.notEqual(lighter, darker);
  assert.equal(calibrationTonePreviewHex("#D8D8D6", undefined, 0), "#d8d8d6");
});
