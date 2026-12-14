import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
const base=process.env.G1_BASE_URL??"http://127.0.0.1:4185",evidence=process.env.WINC_EVIDENCE_DIR;
if(!evidence)throw new Error("Set WINC_EVIDENCE_DIR to the evidence output directory");
await mkdir(evidence,{recursive:true});
const browser=await chromium.launch({args:["--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
try{
 const page=await browser.newPage({viewport:{width:1440,height:900}}),errors=[];
 page.on("pageerror",e=>errors.push(e.message));page.on("console",m=>{if(/shader error|WebGL: INVALID|THREE\.WebGLProgram/i.test(m.text()))errors.push(m.text());});
 await page.addInitScript(()=>localStorage.setItem("wincyc_cookie_consent",JSON.stringify({status:"rejected_all",consent:{necessary:true,analytics:false,marketing:false,functional:false},savedAt:new Date().toISOString()})));
 await page.route("**/*",route=>{const u=new URL(route.request().url());return u.origin===new URL(base).origin||(route.request().resourceType()==="image"&&u.protocol==="https:")?route.continue():route.abort();});
 await page.goto(new URL("/designer-studio/calibration/g1",base).href,{waitUntil:"domcontentloaded"});await page.getByRole("heading",{name:"Material & Finish Lab"}).waitFor();
 await page.locator('[data-testid="calibration-finish"][data-code="WINC-ANTIQUE-COPPER"]').click();await page.getByRole("button",{name:"Advanced",exact:true}).click();
 const group=page.locator("details.fl-group").filter({has:page.locator("summary",{hasText:"Oxidation and ageing"})});await group.evaluate(e=>{e.open=true;});
 const set=async(label,value)=>{const input=page.getByRole("spinbutton",{name:label,exact:true});await input.fill(String(value));await input.blur();};
 const results=[];
 for(const geometry of ["disc","plate","sphere","cylinder"]){
  await page.getByLabel("Preview geometry",{exact:true}).selectOption(geometry);
  await set("Oxidation morphology",.5);await set("Organic pattern frequency (×)",4);
  await page.waitForFunction(()=>{const v=document.querySelector('[data-testid="coupon-B"]');return v?.querySelector("canvas")?.dataset.calibrationFrame===v.dataset.calibrationState;});
  const root=page.locator('[data-testid="coupon-B"]'),state=JSON.parse(await root.getAttribute("data-calibration-state"));
  assert.equal(state.recipe.patinaMorphology,.5);assert.equal(state.recipe.patinaMorphologyScale,4);
  const canvas=root.locator("canvas"),pixels=await canvas.evaluate(c=>{const x=document.createElement("canvas");x.width=c.width;x.height=c.height;const ctx=x.getContext("2d",{willReadFrequently:true});ctx.drawImage(c,0,0);return Array.from(ctx.getImageData(0,0,c.width,c.height).data);});
  assert.ok(pixels.some((value,index)=>index%4!==3&&value!==36),`${geometry} preview must render non-background pixels`);
  const screenshot=path.join(evidence,`antique-copper-${geometry}-morphology-0p5-frequency-4-1440x900.png`);await page.screenshot({path:screenshot,fullPage:true,animations:"disabled"});
  results.push({geometry,morphology:.5,frequency:4,screenshot,rendered:true});
 }
 assert.deepEqual(errors,[]);
 console.log(JSON.stringify({status:"PASS",finish:"WINC-ANTIQUE-COPPER",renderer:"shared G1",geometryMappings:["radial","planar","volume","cylinder"],results,browserAndShaderErrors:errors.length,profileSaved:false,note:"Shader compilation/mapping smoke only; not a finish-match acceptance."},null,2));
}finally{await browser.close();}
