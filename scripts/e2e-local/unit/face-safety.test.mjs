import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PlaneGeometry, RingGeometry } from "three";
import { FontLoader } from "three/examples/jsm/loaders/FontLoader.js";
import { analyseFace, fitLayer, fitsFace, overlapsArtwork, placementBoxes, suggestCentre } from "../../../src/features/editor/lib/faceSafety.ts";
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
import { examples,exampleGeometry } from "../../../src/features/editor/lib/artworkExamples.ts";

test("synthetic shapes never inherit masks from a retired factory model", () => {
  for (const model of examples) {
    const part=exampleGeometry(model);
    part.name="button-4hole";
    assert.equal(placementFixture([part]),null);
    part.translate(1,0,0);
    assert.equal(placementFixture([part]),null);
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

test("each manual text path respects its shape, margin and minimum size", () => {
  const map = analyseFace([new PlaneGeometry(24,24)],24);
  const text = newTextLayer("a",24,"WINC");
  for (const path of ["straight","circle","edge"]) {
    const fit = fitLayer(map,text,font,.5,1,undefined,true,undefined,path);
    assert.ok(fit,path);
    assert.equal(fit.placement.edge ? "edge" : fit.placement.layout,path);
    assert.ok(fit.style.text_size_mm >= 1);
    assert.ok(fitsFace(map,fit,font,.5));
    assert.equal(fitLayer(map,text,font,15,1,undefined,true,undefined,path),null);
  }
});

test("logo auto-fit avoids holes and preserves the source proportions", () => {
  const map = analyseFace([new RingGeometry(4,12,96)],24);
  const logo = newLogoLayer("a",24,1.25);
  const fit = fitLayer(map,logo,undefined,.5,1,undefined,true);
  assert.ok(fit && fitsFace(map,fit,undefined,.5));
  assert.equal(fit.content.aspect,1.25);
  assert.equal(fitsFace(map,logo),false);
});

test("rotated artwork footprints and alternatives avoid an occupied centre", () => {
  const box = {x:0,y:0,w:8,h:1,angle:Math.PI/4};
  assert.equal(overlapsArtwork([box],[{...box,angle:-box.angle}]),true);
  assert.equal(overlapsArtwork([box],[{...box,y:3}]),false);
  const map = analyseFace([new PlaneGeometry(24,24)],24);
  const logo = newLogoLayer("a",24,1.25);
  const choices = [];
  const occupied = [{...box,w:5,h:5}];
  fitLayer(map,logo,undefined,.5,1,undefined,true,choices,undefined,occupied);
  assert.ok(choices.length>1);
  for (const fit of choices) {
    assert.equal(fitsFace(map,fit),true);
    assert.equal(overlapsArtwork(placementBoxes(fit),occupied),false);
    assert.equal(fit.content.aspect,1.25);
  }
});

test("logo size proposals preserve the front mask, source dimensions and process permissions", async () => {
  const {trialFit} = await import("../../../src/features/editor/lib/layoutTrials.ts");
  const {template} = await import("../../../src/features/editor/lib/processingRules.ts");
  const map = analyseFace([new PlaneGeometry(24,24)],24);
  const logo = newLogoLayer("test",24,1.25);
  const previous = structuredClone(logo);
  const rules = template("full");
  const fit = trialFit(map,logo,undefined,rules,24,32);
  assert.ok(fit);
  assert.equal(fit.content.aspect,1.25);
  assert.deepEqual(logo,previous);
  assert.equal(trialFit(map,logo,undefined,rules,24,24),null);
  assert.equal(trialFit(map,logo,undefined,rules,24,32,9),null);
  rules.areas[0].logo=false;
  assert.equal(trialFit(map,logo,undefined,rules,24,32),null);
  logo.placement.face="back";
  assert.equal(trialFit(map,logo,undefined,null,24,32),null);
});
