import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { RingGeometry, PlaneGeometry } from "three";
import { FontLoader } from "three/examples/jsm/loaders/FontLoader.js";
import { analyseFace, fitsFace } from "../../../src/features/editor/lib/faceSafety.ts";
import { newTextLayer, newLogoLayer, scaleLayers } from "../../../src/features/editor/lib/recipe.ts";
import { locate, reflow } from "../../../src/features/editor/lib/designFit.ts";
import { disjoint } from "../../../src/features/editor/lib/multiLayout.ts";

const font = new FontLoader().parse(JSON.parse(readFileSync("public/fonts/poppins-semibold.typeface.json")));
const text = newTextLayer("new-upload",24,"WINC");
const fonts = {[text.content.font.key]:font};
const ring = analyseFace([new RingGeometry(5,12,96)],24);
const guide = () => ({map:ring,margin:.5,minimum:1});

test("unseen hollow model fits text and logo without moving the first layer",()=>{
  const a = locate(text,[],guide,fonts);
  assert.ok(a && fitsFace(ring,a,font,.5));
  const before = structuredClone(a);
  const b = locate(newLogoLayer("logo",24,1.5),[a],guide,fonts);
  assert.ok(b && fitsFace(ring,b,undefined,.5) && disjoint([a,b],fonts));
  assert.equal(b.content.aspect,1.5);
  assert.deepEqual(before,a);
});

test("no automatic fallback across a denied part, missing font or pinned group",()=>{
  assert.equal(locate(text,[],()=>({...guide(),target:99}),fonts),null);
  assert.equal(locate(text,[],guide,{}),null);
  assert.equal(locate({...text,layoutGroup:{id:"g",pinned:true,name:"Fixed"}},[],guide,fonts),null);
  assert.equal(locate(text,[],()=>({...guide(),margin:7}),fonts),null);
});

test("resize keeps the minimum and hidden state or fails as a whole",()=>{
  const small = scaleLayers([text,{...text,id:"hidden",visible:false}],.3);
  const plane = analyseFace([new PlaneGeometry(7.2,7.2)],7.2);
  const result = reflow(small,()=>({...guide(),map:plane}),fonts);
  assert.ok(result && result[0].style.text_size_mm>=1);
  assert.equal(result[1],small[1]);
  assert.ok(small[0].style.text_size_mm<1);
  assert.equal(reflow(small,()=>({...guide(),map:plane,minimum:20}),fonts),null);
});

test("opposite sides do not reserve each other's print area",()=>{
  const flat = () => ({...guide(),map:analyseFace([new PlaneGeometry(24,24)],24)});
  const logo = newLogoLayer("back",24,1);
  logo.placement.face="back";
  assert.equal(locate(text,[logo],flat,fonts),text);
});
