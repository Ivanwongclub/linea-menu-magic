import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const base=process.env.G1_BASE_URL??"http://127.0.0.1:4185", evidence=process.env.WINC_EVIDENCE_DIR;
if(!evidence)throw new Error("Set WINC_EVIDENCE_DIR to the evidence output directory");
await mkdir(evidence,{recursive:true});
const finishes=["WINC-ANTIQUE-COPPER","WINC-ANTIQUE-BRASS","WINC-ANTIQUE-SILVER"];
const browser=await chromium.launch({args:["--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
try{
 const page=await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:1}),errors=[];
 page.on("pageerror",e=>errors.push(e.message));page.on("console",m=>{if(/shader error|WebGL: INVALID|THREE\.WebGLProgram/i.test(m.text()))errors.push(m.text());});
 await page.addInitScript(()=>localStorage.setItem("wincyc_cookie_consent",JSON.stringify({status:"rejected_all",consent:{necessary:true,analytics:false,marketing:false,functional:false},savedAt:new Date().toISOString()})));
 await page.route("**/*",route=>{const u=new URL(route.request().url());return u.origin===new URL(base).origin||(route.request().resourceType()==="image"&&u.protocol==="https:")?route.continue():route.abort();});
 await page.goto(new URL("/designer-studio/calibration/g1",base).href,{waitUntil:"domcontentloaded"});await page.getByRole("heading",{name:"Material & Finish Lab"}).waitFor();
 await page.getByLabel("Preview geometry",{exact:true}).selectOption("disc");await page.getByLabel("Lighting",{exact:true}).selectOption("balanced");await page.getByRole("button",{name:"Advanced",exact:true}).click();
 const results=[];
 for(const id of finishes){
  await page.locator(`[data-testid="calibration-finish"][data-code="${id}"]`).click();
  await page.getByRole("button",{name:"Advanced",exact:true}).click();
  await page.getByTestId("load-curated-reference").click();
  await page.waitForFunction(()=>{const i=document.querySelector('[data-testid="calibration-reference-pane"] img');return i?.complete&&i.naturalWidth>0;});
  await page.getByRole("button",{name:"Save A baseline"}).click();
  const baseline=JSON.parse(await page.locator('[data-testid="coupon-A"]').getAttribute("data-calibration-state")).recipe;
  assert.equal(baseline.patinaMorphology,0,`${id} owner morphology start remains zero`);
  const group=page.locator("details.fl-group").filter({has:page.locator("summary",{hasText:"Oxidation and ageing"})});await group.evaluate(element=>{element.open=true;});
  const set=async(label,value)=>{const input=page.getByRole("spinbutton",{name:label,exact:true});await input.fill(String(value));await input.blur();};
  for(const amount of [.25,.5,1]){
   if(amount!==.25)await page.getByRole("button",{name:"Reset recipe",exact:true}).click();
   await set("Oxidation morphology",amount);await set("Organic pattern frequency (×)",1);await set("Oxidation boundary softness",.3);
   await page.waitForFunction(()=>{const v=document.querySelector('[data-testid="coupon-B"]');return v?.querySelector("canvas")?.dataset.calibrationFrame===v.dataset.calibrationState;});
   const recipe=JSON.parse(await page.locator('[data-testid="coupon-B"]').getAttribute("data-calibration-state")).recipe;
   assert.equal(recipe.patinaMorphology,amount);assert.equal(recipe.patinaMorphologyScale,1);assert.equal(recipe.patinaBoundarySoftness,.3);
   assert.deepEqual(JSON.parse(await page.locator('[data-testid="coupon-A"]').getAttribute("data-calibration-state")).recipe,baseline,`${id} A baseline preserved`);
   const screenshot=path.join(evidence,`${id.toLowerCase()}-morph-${String(amount).replace(".","p")}-soft-0p3-1440x900.png`);await page.screenshot({path:screenshot,fullPage:true,animations:"disabled"});
   results.push({id,ownerStartMorphology:baseline.patinaMorphology,candidateMorphology:recipe.patinaMorphology,candidateScale:recipe.patinaMorphologyScale,boundarySoftness:recipe.patinaBoundarySoftness,ownerF0:baseline.conductorF0,ownerHex:baseline.baseColour,screenshot,baselinePreserved:true});
  }
  await page.getByRole("button",{name:"Clear baseline",exact:true}).click();
 }
 assert.deepEqual(errors,[]);
 console.log(JSON.stringify({status:"PASS",finishes,geometry:"30 mm radial disc",lighting:"balanced neutral finish-match studio",exposure:.92,renderer:"shared G1",results,browserAndShaderErrors:errors.length,profileSaved:false,note:"This verifies the generic Lab morphology mapping on three oxidized recipes; it is not a finish match or WINC physical sample acceptance."},null,2));
}finally{await browser.close();}
