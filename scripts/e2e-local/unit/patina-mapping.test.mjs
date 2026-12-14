import assert from "node:assert/strict";
import test from "node:test";
import {
  connectedPatinaBandCenterMm,
  connectedPatinaScaleForBandCenterMm,
  connectedPatinaWavelengthBandMm,
  patinaMorphologyBandCenterMm,
  patinaMorphologyFrequencyForBandCenterMm,
  patinaWavelengthBandsMm,
} from "../../../src/features/editor/lib/materials/patinaMapping.ts";

test("connected Fourier band estimate and frequency input round-trip", () => {
  for (const [spread, scale] of [[0, 1], [0.3, 1], [0.5, 0.5], [1, 8]]) {
    const centre = connectedPatinaBandCenterMm(spread, scale);
    const recovered = connectedPatinaScaleForBandCenterMm(spread, centre, 0.25, 8);
    const [short, long] = connectedPatinaWavelengthBandMm(spread, scale);
    assert.ok(Math.abs(recovered - scale) < 1e-12);
    assert.ok(short < centre && centre < long);
  }
  assert.throws(() => connectedPatinaScaleForBandCenterMm(0.3, 0), /finite and positive/i);
  assert.throws(() => connectedPatinaWavelengthBandMm(0.3, 9), /between 0.25 and 8/i);
});

test("estimated morphology band centre maps to and from the existing frequency recipe value", () => {
  for (const [spread, frequency] of [[0, 1], [0.3, 2.5], [0.5, 0.25], [1, 8]]) {
    const centreMm = patinaMorphologyBandCenterMm(spread, frequency);
    const recoveredFrequency = patinaMorphologyFrequencyForBandCenterMm(spread, centreMm, 0.25, 8);
    assert.ok(Math.abs(recoveredFrequency - frequency) < 1e-12);
  }
});

test("targeting morphology band centre preserves the estimated wavelength bounds", () => {
  const spread = 0.5;
  const targetCentre = 4.43;
  const frequency = patinaMorphologyFrequencyForBandCenterMm(spread, targetCentre, 0.25, 8);
  const { morphology: [short, long] } = patinaWavelengthBandsMm(spread);
  const range = [short / frequency, long / frequency];
  const geometricCentre = Math.sqrt(range[0] * range[1]);
  assert.ok(Math.abs(geometricCentre - targetCentre) < 0.01);
  assert.ok(range[0] < targetCentre && range[1] > targetCentre);
});

test("target wavelength clamps to the validated recipe frequency bounds", () => {
  assert.equal(patinaMorphologyFrequencyForBandCenterMm(0.5, 0.0001, 0.25, 8), 8);
  assert.equal(patinaMorphologyFrequencyForBandCenterMm(0.5, 1000, 0.25, 8), 0.25);
});

test("morphology wavelength conversion rejects invalid values", () => {
  assert.throws(() => patinaMorphologyBandCenterMm(Number.NaN, 1));
  assert.throws(() => patinaMorphologyBandCenterMm(0.5, 0));
  assert.throws(() => patinaMorphologyFrequencyForBandCenterMm(0.5, 0, 0.25, 8));
  assert.throws(() => patinaMorphologyFrequencyForBandCenterMm(0.5, 1, 0, 8));
});
