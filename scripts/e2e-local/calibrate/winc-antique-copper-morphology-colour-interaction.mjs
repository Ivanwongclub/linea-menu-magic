import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const base=process.env.G1_BASE_URL??"http://127.0.0.1:4185",evidence=process.env.WINC_EVIDENCE_DIR;
if(!evidence)throw new Error("Set WINC_EVIDENCE_DIR to the evidence output directory");
const referenceImage="https://metaloffcuts.co.uk/wp-content/uploads/2025/03/Antique-Copper-1.png";
await mkdir(evidence,{recursive:true});
const candidates=[
 {name:"muted-bronze-morph-0p25",tone:-.30,tint:"#A88973",oxide:"#45331F",coverage:.44,blend:.5,detail:.75,morphology:.25,frequency:1,softness:.3},
 {name:"brown-copper-morph-0",tone:-.75,tint:"#9A9088",oxide:"#6B432B",coverage:.85,blend:.35,detail:.75,morphology:0,frequency:1,softness:.3},
 {name:"brown-copper-morph-0p25",tone:-.75,tint:"#9A9088",oxide:"#6B432B",coverage:.85,blend:.35,detail:.75,morphology:.25,frequency:1,softness:.3},
 {name:"brown-copper-morph-0p5",tone:-.75,tint:"#9A9088",oxide:"#6B432B",coverage:.85,blend:.35,detail:.75,morphology:.5,frequency:1,softness:.3},
];
const browser=await chromium.launch({args:["--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
try{
 const page=await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:1}),errors=[];
 page.on("pageerror",e=>errors.push(e.message));page.on("console",m=>{if(/shader error|WebGL: INVALID|THREE\.WebGLProgram/i.test(m.text()))errors.push(m.text());});
 await page.addInitScript(()=>localStorage.setItem("wincyc_cookie_consent",JSON.stringify({status:"rejected_all",consent:{necessary:true,analytics:false,marketing:false,functional:false},savedAt:new Date().toISOString()})));
 await page.route("**/*",route=>{const u=new URL(route.request().url());return u.origin===new URL(base).origin||u.hostname==="metaloffcuts.co.uk"?route.continue():route.abort();});
 await page.goto(new URL("/designer-studio/calibration/g1",base).href,{waitUntil:"domcontentloaded"});await page.getByRole("heading",{name:"Material & Finish Lab"}).waitFor();
 await page.getByLabel("Preview geometry",{exact:true}).selectOption("disc");await page.getByLabel("Lighting",{exact:true}).selectOption("balanced");
 await page.locator('[data-testid="calibration-finish"][data-code="WINC-ANTIQUE-COPPER"]').click();await page.getByTestId("load-curated-reference").click();
 await page.waitForFunction(expected=>{const img=document.querySelector('[data-testid="calibration-reference-pane"] img');return img?.complete&&img.naturalWidth===1024&&img.src===expected;},referenceImage);
 await page.getByRole("button",{name:"Save A baseline"}).click();const baseline=JSON.parse(await page.locator('[data-testid="coupon-A"]').getAttribute("data-calibration-state")).recipe;
 await page.getByRole("button",{name:"Advanced",exact:true}).click();const group=page.locator("details.fl-group").filter({has:page.locator("summary",{hasText:"Oxidation and ageing"})});await group.evaluate(el=>{el.open=true;});
 const setNumber=async(label,value)=>{const input=page.getByRole("spinbutton",{name:label,exact:true});await input.fill(String(value));await input.blur();};
 const setColour=async(label,value)=>{const input=page.getByLabel(label,{exact:true});await input.fill(value);await input.press("Enter");};
 const canvas=page.locator('[data-testid="coupon-B"] canvas');
 const metrics=async()=>canvas.evaluate(node=>{const scratch=document.createElement("canvas");scratch.width=node.width;scratch.height=node.height;const c=scratch.getContext("2d",{willReadFrequently:true});c.drawImage(node,0,0);const {data,width,height}=c.getImageData(0,0,node.width,node.height);const r=Math.min(width,height)*.30,cx=width/2,cy=height/2,rgb=[0,0,0];let n=0;const values=[[],[],[]];for(let y=0;y<height;y++)for(let x=0;x<width;x++){if((x-cx)**2+(y-cy)**2>r*r)continue;const i=(y*width+x)*4,px=[data[i],data[i+1],data[i+2]];if(Math.abs(px[0]-36)+Math.abs(px[1]-36)+Math.abs(px[2]-38)<12)continue;for(let k=0;k<3;k++){rgb[k]+=px[k];values[k].push(px[k]);}n++;}return{meanRgb:rgb.map(v=>Number((v/n).toFixed(2))),medianRgb:values.map(a=>{a.sort((x,y)=>x-y);return a[Math.floor(a.length/2)];}),pixels:n};});
 const results=[];
 for(const candidate of candidates){
  await page.getByRole("button",{name:"Reset recipe",exact:true}).click();
  await setNumber("Tone",candidate.tone);await setColour("Reflectance tint",candidate.tint);await setColour("Oxide colour",candidate.oxide);
  await page.getByLabel("Oxidation blend",{exact:true}).selectOption("softCoverage");
  await setNumber("Oxidation coverage",candidate.coverage);await setNumber("Patina spread",.3);await setNumber("Oxidation detail",candidate.detail);await setNumber("Oxidation morphology",candidate.morphology);
  if(candidate.morphology>0)await setNumber("Organic pattern frequency (×)",candidate.frequency);
  await setNumber("Oxidation boundary softness",candidate.softness);await setNumber("Oxide material blend strength",candidate.blend);
  await page.waitForFunction(expected=>{const v=document.querySelector('[data-testid="coupon-B"]');try{const x=JSON.parse(v.dataset.calibrationState).recipe;return v.querySelector("canvas").dataset.calibrationFrame===v.dataset.calibrationState&&x.tone===expected.tone&&x.baseColour===expected.tint&&x.secondaryColour===expected.oxide&&x.oxideCoverage===expected.coverage&&x.patinaMaterialBlend===expected.blend&&x.patinaMorphology===expected.morphology;}catch{return false;}},candidate);
  const recipe=JSON.parse(await page.locator('[data-testid="coupon-B"]').getAttribute("data-calibration-state")).recipe;
  const screenshot=path.join(evidence,`${candidate.name}-1440x900.png`);await page.screenshot({path:screenshot,fullPage:true,animations:"disabled"});
  assert.deepEqual(JSON.parse(await page.locator('[data-testid="coupon-A"]').getAttribute("data-calibration-state")).recipe,baseline);
  results.push({...candidate,ownerF0:recipe.conductorF0,rendered:await metrics(),screenshot,ownerBaselinePreserved:true});
 }
 assert.deepEqual(errors,[]);
 console.log(JSON.stringify({status:"PASS",finish:"WINC-ANTIQUE-COPPER",reference:"owner-selected Metal Offcuts online digital target; not a WINC physical sample",geometry:"30 mm radial disc",renderer:"shared G1",lighting:"balanced neutral finish-match studio",exposure:.92,ownerF0:baseline.conductorF0,ownerRecipePreserved:true,results,browserAndShaderErrors:errors.length,profileSaved:false},null,2));
}finally{await browser.close();}
