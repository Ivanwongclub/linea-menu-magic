import { buttonKeepOuts } from "../../../../src/features/editor/lib/placementFixtures";
import * as T from "three";
import { FontLoader } from "three/examples/jsm/loaders/FontLoader.js";
import typeface from "../../../../public/fonts/poppins-semibold.typeface.json";
import { parseObjSurfaceParts } from "../../../../src/features/editor/lib/objSurfaceParts";
import { decoratedFaceRotation } from "../../../../src/features/editor/lib/prepareModel";
import { prepareVolumeFixture } from "../../../../src/features/editor/lib/materials/curvedFixture";
import { finishNames, previewMetal } from "../../../../src/features/editor/lib/materials/approvedPreview";
import { analyseFace, fitsFace, suggestCentre, type FaceMap } from "../../../../src/features/editor/lib/faceSafety";
import { glyphOutlines } from "../../../../src/features/editor/lib/glyphOutlines";
import { layoutText, type TypefaceMetrics } from "../../../../src/features/editor/lib/textLayout";
import { newTextLayer, newLogoLayer, type Layer } from "../../../../src/features/editor/lib/recipe";
import { buildStudioScene, BALANCED_CALIBRATION_STUDIO } from "../../../../src/features/editor/lib/studioEnvironment";
import { GL_SETTINGS } from "../../../../src/features/editor/lib/renderSettings";

declare const ARTWORK: string[];
const get = (id: string) => document.getElementById(id) as HTMLInputElement;
const font = new FontLoader().parse(typeface);
const models = ARTWORK.map(text => {
  const model = parseObjSurfaceParts(text);
  model.quaternion.copy(decoratedFaceRotation(model));
  return model;
});
const products = [
  { name: "四孔鈕", size: 24, y: 0, height: 1.85, note: "原型孔底封閉。四個橙圈按原型孔壁位置手動排除，並非自動辨認通孔。" },
  { name: "長方金屬牌", size: 32, y: 0, height: 3.2, note: "圓角牌原型。可試旋轉 Logo 至角位或縮小產品，檢查邊界。" },
  { name: "MO05　貝殼拉片", size: 46.08, y: -11, height: 2.2, note: "使用目錄模型，只為貝殼試色及排字。拉頭和連接件排除，灰色為示意材質。" },
];
const scene = new T.Scene();
const renderer = new T.WebGLRenderer({ canvas: get("view"), antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setSize(960, 960, false);
Object.assign(renderer, GL_SETTINGS);
const pmrem = new T.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(buildStudioScene(BALANCED_CALIBRATION_STUDIO), .02, .1, 500).texture;
const camera = new T.OrthographicCamera(-.62, .62, .62, -.62, .1, 300);
camera.position.z = 120;
const other = new T.MeshStandardMaterial({ color: 0x86898d, metalness: .75, roughness: .34 });
const finish = document.querySelector("select")!;
finishNames.forEach((name, i) => finish.add(new Option(String(i+1).padStart(2,"0")+"　"+name.slice(5).replaceAll("-", " "), name)));
const buttons = [...document.querySelectorAll<HTMLButtonElement>("#products button")];
const mask = document.querySelector<HTMLCanvasElement>("#mask")!;
const mid = (n: number) => (n-1)/2;
let index = 0, extent = 24, mode = "circle", limited = true;
let centre = { x: 0, y: 0 };
let map: FaceMap, pass: ReturnType<typeof previewMetal>;
let holes: { x: number; y: number; radius: number }[] = [];
let parts: T.BufferGeometry[] = [];

function renderMetal() {
  pass?.dispose();
  pass = previewMetal(finish.value, [parts[0]], extent);
  scene.clear();
  parts.forEach((g,i) => scene.add(new T.Mesh(g, i ? other : pass.material)));
  camera.zoom = 1/extent;
  camera.updateProjectionMatrix();
  renderer.render(scene, camera);
}

function rebuild() {
  const model = models[index];
  model.scale.setScalar(1); model.position.setScalar(0);
  const size = new T.Box3().setFromObject(model,true).getSize(new T.Vector3());
  model.scale.setScalar(extent / Math.max(size.x, size.y));
  model.position.sub(new T.Box3().setFromObject(model,true).getCenter(new T.Vector3()));
  model.updateMatrixWorld(true);
  parts.forEach(g => g.dispose());
  parts = model.children.map(child => {
    const g = prepareVolumeFixture((child as T.Mesh).geometry);
    g.applyMatrix4(child.matrixWorld);
    g.setAttribute("g1ProductMm", g.getAttribute("position").clone());
    g.setAttribute("g1ProductNormal", g.getAttribute("normal").clone());
    return g;
  });
  holes = index ? [] : buttonKeepOuts(extent);
  map = analyseFace(parts, extent, holes);
  const n = map.size;
  mask.width = mask.height = n;
  const ctx = mask.getContext("2d")!;
  const image = ctx.createImageData(n,n);
  map.cells.forEach((d,i) => {
    if (d > .5*map.scale && map.owner[i] === 0) image.data.set([29,216,152,255], ((n-1-Math.floor(i/n))*n+i%n)*4);
  });
  ctx.putImageData(image,0,0);
  const width = n/map.scale/extent/1.24*100;
  mask.style.cssText = "width:"+width+"%;height:"+width+"%;inset:"+(100-width)/2+"%";
  renderMetal();
}

function layerAt(at = centre): Layer {
  const h = +get("height").value;
  const l = mode === "logo" ? newLogoLayer("sample",extent,2) : newTextLayer("sample",extent,get("text").value);
  if (l.kind === "logo") l.content.width_mm = h*2;
  else {
    l.placement.layout = mode === "circle" ? "circle" : "straight";
    l.placement.radius_mm = extent*(index === 0 ? .34 : .16);
    l.style.text_size_mm = h;
  }
  l.placement.centre_mm = at;
  l.placement.rotation_deg = l.placement.arc_position_deg = +get("angle").value;
  return l;
}
function fits(l: Layer) { return fitsFace(map,l,font,.5,0); }
function draw(note = "") {
  const layer = layerAt(), ok = fits(layer), h = +get("height").value;
  for (const k of ["straight","circle","logo","old","now"]) get(k).setAttribute("aria-pressed",String(k===mode || k===(limited?"now":"old")));
  get("text").disabled = mode==="logo";
  get("mm").textContent = extent.toFixed(2)+" mm";
  get("h").textContent = h.toFixed(2)+" mm";
  get("deg").textContent = get("angle").value+"°";
  get("coords").textContent = [centre.x,centre.y].map(v => v.toFixed(1)).join(" , ")+" mm";
  get("feedback").textContent = note || (ok === null ? "請輸入文字" : !ok ? "超出可用區 · 請調整大小或位置" : limited ? "位於可用區內 · 未經生產審批" : "舊版模擬 · 拖動不受限制");
  get("feedback").classList.toggle("bad", !!note || !ok);
  mask.hidden = !get("show").checked || !limited;
  const marks = !limited ? "" : holes.map(p => '<circle cx="'+p.x+'" cy="'+p.y+'" r="'+p.radius+'" stroke="#fc9453" stroke-width=".11" fill="#412819" fill-opacity=".35"/>').join("");
  let paths = "";
  if (layer.kind === "logo") {
    paths = '<path transform="translate('+centre.x+' '+centre.y+') rotate('+(-layer.placement.rotation_deg)+') scale('+h+')" d="M-1 .5H-.65L-.4 -.12L-.14 .5H.14L.4 -.12L.65 .5H1L.55 -.5H.26L0 .06L-.26 -.5H-.55Z"/>';
  } else for (const g of layoutText(font.data as unknown as TypefaceMetrics,layer)) {
    const d = glyphOutlines(font,g.char,h).flatMap(o => [o.outer,...o.holes]).map(loop => "M"+loop.map(v => v.x+" "+v.y).join("L")+"Z").join("");
    paths += '<path transform="translate('+g.x+' '+g.y+') rotate('+(g.rotationZ*180/Math.PI)+')" d="'+d+'"/>';
  }
  get("ink").innerHTML = '<g transform="scale('+(1/extent)+' '+(-1/extent)+')">'+marks+'<g fill="'+(ok?"#fff9eb":"#ff5530")+'" stroke="#211e18" stroke-width="'+(.002*extent)+'" paint-order="stroke" fill-rule="evenodd">'+paths+'</g></g>';
}
function find() {
  const next = suggestCentre(map,layerAt(),font,.5,0);
  if (next) centre = next;
  draw(next ? "" : "未找到位置 · 請縮小圖案或縮短文字");
}
function move(to: typeof centre) {
  if (limited && !fits(layerAt(to))) return draw("已阻止越界 · 保留原位");
  centre = to;
  draw();
}
function reset(i: number) {
  index = i;
  const p = products[i];
  extent = p.size;
  centre = { x:0,y:p.y };
  mode = i ? "straight" : "circle";
  limited = true;
  buttons.forEach((b,j) => b.setAttribute("aria-pressed",String(j===i)));
  finish.selectedIndex = [4,3,5][i];
  get("title").textContent = p.name;
  get("info").textContent = p.note+"　所有尺寸調整均為模擬。文字及 Logo 以平面投影示意。";
  Object.assign(get("size"),{ min:p.size*.6,max:p.size*1.4,value:p.size });
  get("angle").value = "0";
  get("height").value = String(p.height);
  get("text").value = "WINC";
  rebuild(); find();
}
buttons.forEach((b,i) => b.onclick = () => reset(i));
get("reset").onclick = () => reset(index);
get("test").onclick = () => move(index===0 ? {x:0,y:-.19*extent} : index===1 ? {x:.43*extent,y:0} : {x:0,y:.14*extent});
get("fit").onclick = find;
get("old").onclick = () => {limited=false;draw();};
get("now").onclick = () => {limited=true;find();};
for (const k of ["straight","circle","logo"]) get(k).onclick = () => {mode=k;find();};
for (const k of ["text","angle","height","show"]) get(k).oninput = () => draw();
finish.onchange = renderMetal;
get("size").onchange = () => {
  const ratio = +get("size").value/extent;
  extent *= ratio;
  centre = {x:centre.x*ratio,y:centre.y*ratio};
  get("height").value = String(+get("height").value*ratio);
  rebuild(); if (limited) find(); else draw();
};
const stage = get("stage");
function drag(e: PointerEvent) {
  const r = stage.getBoundingClientRect();
  move({x:((e.clientX-r.left)/r.width-.5)*1.24*extent, y:(.5-(e.clientY-r.top)/r.height)*1.24*extent});
}
stage.onpointerdown = e => { stage.setPointerCapture(e.pointerId); drag(e); };
stage.onpointermove = e => { if (stage.hasPointerCapture(e.pointerId)) drag(e); };
reset(0);
