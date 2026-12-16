import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PlaneGeometry, RingGeometry } from "three";
import { FontLoader } from "three/examples/jsm/loaders/FontLoader.js";
import { analyseFace, fitsFace, suggestCentre } from "../../../src/features/editor/lib/faceSafety.ts";
import { edgeMarginMm, layerDimensions } from "../../../src/features/editor/lib/layerMeasurements.ts";
import { manufacturingWarnings } from "../../../src/features/editor/lib/manufacturing.ts";
import { newLogoLayer, newTextLayer, scaleLayers } from "../../../src/features/editor/lib/recipe.ts";

const font = new FontLoader().parse(JSON.parse(readFileSync(new URL("../../../public/fonts/poppins-semibold.typeface.json", import.meta.url))));
test("limiting logo corner includes negative offsets and rotation", () => {
  const logo = newLogoLayer("a",20,2);
  logo.placement.centre_mm.x = -8;
  assert.equal(edgeMarginMm(logo,10), 10 - Math.hypot(12,2));
  assert.equal(manufacturingWarnings([{layer:logo,strokeMm:null}],null,10)[0].kind,"edgeMargin");
  logo.placement.rotation_deg = 90;
  assert.equal(layerDimensions(logo,10)[2].valueMm, 10 - Math.hypot(10,4));
});
test("arc envelope accounts for displaced centre and baseline", () => {
  const text = newTextLayer("a",20,"WINC");
  Object.assign(text.placement,{layout:"circle",centre_mm:{x:5,y:0},baseline_offset_mm:-.4});
  assert.ok(Math.abs(edgeMarginMm(text,10)+3.6)<1e-6);
});
test("a real through hole entirely inside the logo still rejects it", () => {
  const map = analyseFace([new RingGeometry(1,10,96)],20);
  const logo = newLogoLayer("a",20,2);
  assert.equal(fitsFace(map,logo),false);
  logo.placement.centre_mm = suggestCentre(map,logo);
  assert.equal(fitsFace(map,logo),true);
  logo.placement.rotation_deg = 90;
  logo.placement.centre_mm = {x:0,y:8};
  assert.equal(fitsFace(map,logo),false);
});
test("no bridging adjacent parts or engraving a protected part", () => {
  const map = analyseFace([new PlaneGeometry(10,10).translate(-5,0,0),new PlaneGeometry(10,10).translate(5,0,0)],20);
  const logo = newLogoLayer("a",10,2);
  assert.equal(fitsFace(map,logo),false);
  logo.placement.centre_mm.x = 5;
  assert.equal(fitsFace(map,logo,undefined,.5,0),false);
  assert.equal(fitsFace(map,logo,undefined,.5,1),true);
});
test("fixed mm margin survives a variant change and suggestions leave text size unchanged", () => {
  const text = newTextLayer("a",20,"WINC");
  text.placement.centre_mm.y = 3.1;
  assert.equal(fitsFace(analyseFace([new PlaneGeometry(20,10)],20),text,font),true);
  const [small] = scaleLayers([text],.5);
  const map = analyseFace([new PlaneGeometry(10,5)],10);
  assert.equal(fitsFace(map,small,font),false);
  small.placement.centre_mm = suggestCentre(map,small,font);
  assert.equal(fitsFace(map,small,font),true);
  assert.equal(small.style.text_size_mm,1.2);
  assert.equal(fitsFace(map,small),null);
});
test("no fit for a blocked face, steep slope or oversize logo", () => {
  const logo = newLogoLayer("a",20,2);
  for (const map of [analyseFace([new PlaneGeometry(20,10)],20,[{x:0,y:0,radius:15}]),
    analyseFace([new PlaneGeometry(20,20).rotateX(1)],20), analyseFace([new PlaneGeometry(4,4)],4)]) {
    assert.equal(suggestCentre(map,logo),null);
  }
});

import { placementFixture, buttonKeepOuts } from "../../../src/features/editor/lib/placementFixtures.ts";
import { parseObjSurfaceParts } from "../../../src/features/editor/lib/objSurfaceParts.ts";

test("prototype masks apply to audited geometry, not a shared filename", () => {
  for (const [name, id] of [["button-4hole","button"],["metal-badge","plate"],["Polo_Button_10.8","polo"]]) {
    const root = parseObjSurfaceParts(readFileSync(new URL("../fixtures/legacy-models/"+name+".obj",import.meta.url),"utf8"));
    const parts = root.children.map(c=>c.geometry);
    assert.equal(placementFixture(parts),id);
    parts[0].translate(1,0,0);
    assert.equal(placementFixture(parts),null);
  }
  for (const size of [15,24,32]) {
    const map = analyseFace([new PlaneGeometry(size,size)],size,buttonKeepOuts(size));
    const logo = newLogoLayer("hole",2,1);
    for (const {x,y} of buttonKeepOuts(size)) {
      logo.placement.centre_mm = {x,y};
      assert.equal(fitsFace(map,logo),false);
    }
  }
});
