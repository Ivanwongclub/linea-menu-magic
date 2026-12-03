import assert from "node:assert/strict";
import { test } from "node:test";
import { Box3, Matrix4, Vector3 } from "three";
import { calibrationSphere, solidCalibrationSample } from "../../../src/features/editor/pages/calibrationGeometry.ts";
import { editingHistory, reduceHistory } from "../../../src/features/editor/pages/calibrationHistory.ts";
import { prepareMaterialSurface } from "../../../src/features/editor/lib/materials/surfaceFrame.ts";

test("calibration disc and plate have closed 30 × 30 × 3 mm bounds with a half-millimetre bevel", () => {
  for (const plate of [false, true]) {
    const { front, rear, edge } = solidCalibrationSample(plate);
    const bounds = new Box3();
    for (const geometry of [front, rear, edge]) {
      geometry.computeBoundingBox();
      bounds.union(geometry.boundingBox);
      const normals = geometry.getAttribute("normal");
      const normal = new Vector3();
      for (let vertex = 0; vertex < normals.count; vertex++) {
        assert.ok(Math.abs(normal.fromBufferAttribute(normals, vertex).length() - 1) < 1e-6);
      }
    }
    assert.deepEqual(bounds.getSize(new Vector3()).toArray(), [30, 30, 3]);
    assert.equal(front.boundingBox.max.x, 14.5);
    assert.equal(front.getIndex().count / 3, 128);
    const edgePositions = edge.getAttribute("position");
    const edgeNormals = edge.getAttribute("normal");
    assert.equal(edgePositions.getZ(0), -1.5);
    assert.equal(edgePositions.getZ(8 * 128), -1);
    assert.equal(edgePositions.getZ(9 * 128), 1);
    assert.equal(edgePositions.getZ(edgePositions.count - 1), 1.5);
    assert.ok(edgeNormals.getZ(4 * 128) < -.6 && edgeNormals.getZ(4 * 128) > -.8);
    const surface = prepareMaterialSurface(front, new Matrix4(), 1.5);
    assert.deepEqual(surface.halfSizeMm.toArray(), [14.5, 14.5]);
    assert.deepEqual(surface.geometry.getAttribute("g1SurfaceMm").array.slice(0, 4), new Float32Array([
      0, 0, front.getAttribute("position").getX(1), front.getAttribute("position").getY(1),
    ]));
    assert.equal(prepareMaterialSurface(edge, new Matrix4(), 1.5), null);
    assert.equal(prepareMaterialSurface(rear, new Matrix4(), -1.5), null);
    for (const geometry of [front, rear, edge, surface.geometry]) geometry.dispose();
  }
  const sphere = calibrationSphere();
  assert.equal(prepareMaterialSurface(sphere, new Matrix4(), 15), null);
  sphere.dispose();
});

test("calibration edits retain 100 states and group slider movements in one undo transaction", () => {
  let history = editingHistory({ roughness: 0.4, baseline: null });
  const edit = (update, transaction) => { history = reduceHistory(history, { type: "edit", update, transaction }); };
  const undo = () => { history = reduceHistory(history, { type: "undo" }); };
  const redo = () => { history = reduceHistory(history, { type: "redo" }); };
  const drag = Symbol("roughness");
  for (const roughness of [0.41, 0.45, 0.62]) edit(current => ({ ...current, roughness }), drag);
  assert.equal(history.past.length, 1);
  undo();
  assert.equal(history.current.roughness, 0.4);
  redo();
  assert.equal(history.current.roughness, 0.62);
  edit(current => ({ ...current, baseline: current.roughness }));
  edit(current => ({ ...current, roughness: 0.8 }));
  edit(current => ({ ...current, roughness: current.baseline }));
  undo();
  assert.equal(history.current.roughness, 0.8);
  edit(current => ({ ...current, baseline: null }));
  assert.equal(history.future.length, 0);
  undo();
  assert.equal(history.current.baseline, 0.62);

  for (let i = 0; i < 110; i++) edit(current => ({ ...current, roughness: i / 120 }));
  assert.equal(history.past.length, 100);
  for (let i = 0; i < 100; i++) undo();
  assert.equal(history.future.length, 100);
});
