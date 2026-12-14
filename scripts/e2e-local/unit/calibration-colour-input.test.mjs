import test from "node:test";
import assert from "node:assert/strict";
import { parseCalibrationColourInput } from "../../../src/features/editor/pages/calibrationColourInput.ts";

test("calibration colour input accepts shorthand and full HEX", () => {
  assert.deepEqual(parseCalibrationColourInput("#abc"), { ok: true, hex: "#AABBCC", format: "HEX" });
  assert.deepEqual(parseCalibrationColourInput("c4c5c4"), { ok: true, hex: "#C4C5C4", format: "HEX" });
});

test("calibration colour input accepts comma, spaced and CSS RGB forms", () => {
  assert.deepEqual(parseCalibrationColourInput("196, 197, 196"), { ok: true, hex: "#C4C5C4", format: "RGB" });
  assert.deepEqual(parseCalibrationColourInput("rgb(196 197 196)"), { ok: true, hex: "#C4C5C4", format: "RGB" });
});

test("calibration colour input resolves only its bundled Pantone coated approximations", () => {
  assert.deepEqual(parseCalibrationColourInput("Pantone 185 C"), { ok: true, hex: "#E4002B", format: "Pantone" });
  assert.deepEqual(parseCalibrationColourInput("1234 C"), { ok: false, reason: "unsupported-pantone" });
});

test("invalid colour input cannot change the active colour", () => {
  assert.deepEqual(parseCalibrationColourInput("rgb(300, 2, 3)"), { ok: false, reason: "invalid" });
  assert.deepEqual(parseCalibrationColourInput("not a colour"), { ok: false, reason: "invalid" });
});
