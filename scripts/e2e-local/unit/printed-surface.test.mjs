import assert from "node:assert/strict";
import test from "node:test";
import { BoxGeometry, FrontSide, Group, Mesh, MeshBasicMaterial, PlaneGeometry } from "three";
import { acceleratedRaycast, MeshBVH } from "three-mesh-bvh";
import { printedSurfaceHeight } from "../../../src/features/editor/lib/printedSurface.ts";

test("CMS print probes find the outside of reversed faces without changing the finish or hitting hidden groups", () => {
  const model = new Group();
  const finish = new MeshBasicMaterial({ side: FrontSide });
  const plate = new Mesh(new PlaneGeometry(6, 5), finish);
  plate.rotation.y = Math.PI;
  plate.position.set(1, 0, 4);
  plate.geometry.boundsTree = new MeshBVH(plate.geometry);
  plate.raycast = acceleratedRaycast;
  const rear = new Mesh(new BoxGeometry(11, 5, 1), finish);
  const hidden = new Group();
  hidden.visible = false;
  hidden.position.z = 7;
  hidden.add(rear.clone());
  model.add(rear, plate, hidden);
  model.updateMatrixWorld(true);
  assert.equal(printedSurfaceHeight(model, [[1, 0], [5, 0]], 10), 4);
  assert.equal(printedSurfaceHeight(model, [[6, 0]], 10), undefined);
  assert.equal(plate.material, finish);
  assert.equal(finish.side, FrontSide);
  assert.equal(plate.raycast, acceleratedRaycast);
  plate.visible = false;
  assert.equal(printedSurfaceHeight(model, [[1, 0]], 10), 0.5);
});
