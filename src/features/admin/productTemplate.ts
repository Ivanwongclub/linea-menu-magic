import type {AdminProductRow} from "./hooks/useAdminProducts";
import { strFromU8,strToU8,unzipSync,zipSync } from "fflate";
import { supabase } from "@/integrations/supabase/client";
import type { AppLanguage } from "@/features/i18n/translations";

export const labels = {
  en:"Item code|Product name (EN)|Product type|Brand name|Category|Size|Description|Primary material|Material content|Country of origin|Recycled content?|Recycled material|Recycled (%)|Main image file|Other image files|Artwork file name|MOQ|Unit|Lead time (days)|Product name (Traditional Chinese)|Product name (Simplified Chinese)|Description (Traditional Chinese)|Description (Simplified Chinese)".split("|"),
  "zh-Hant":"貨號|英文產品名稱|產品類型|品牌名稱|分類|尺寸|英文產品描述|主要物料|物料成分|原產地|含再生材料|再生材料|再生比例（%）|主圖檔名|其他圖片檔名|立體素材檔名|最低訂購量|單位|交貨日數|繁體產品名稱|簡體產品名稱|繁體產品描述|簡體產品描述".split("|"),
  "zh-Hans":"货号|英文产品名称|产品类型|品牌名称|分类|尺寸|英文产品描述|主要物料|物料成分|原产地|含再生材料|再生材料|再生比例（%）|主图文件名|其他图片文件名|立体素材文件名|最低订购量|单位|交货天数|繁体产品名称|简体产品名称|繁体产品描述|简体产品描述".split("|")
};
const col=(i:number)=>String.fromCharCode(65+i);
const escapeXml=(s:string)=>s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
function row(n:number,values:string[],style:number){
 return '<x:row r="'+n+'" ht="45" customHeight="1">'+values.map((s,i)=>'<x:c r="'+col(i)+n+'" s="'+style+'" t="str"><x:v>'+escapeXml(s)+'</x:v></x:c>').join("")+'</x:row>';
}

// Shared options belong to the English master. Translations join by item code.
export async function downloadTemplate(products?:AdminProductRow[]){
 const language="en" as AppLanguage;
 const t=(a:string,b:string,c:string)=>language==="en"?a:language==="zh-Hant"?b:c;
 const [base,cats,mats,options]=await Promise.all([
  fetch('/product-template.xlsx'),
  supabase.from("product_categories").select("*").eq("is_active",true),
  supabase.from("product_materials").select("*").eq("is_active",true),
  supabase.from("catalogue_options").select("*").eq("is_active",true)
 ]);
 if(!base.ok||!cats.data||!mats.data||!options.data)throw Error("template");
 const zip=unzipSync(new Uint8Array(await base.arrayBuffer()));
 const book="xl/workbook.xml";
 const rel="xl/_rels/workbook.xml.rels";
 const types="[Content_Types].xml";
 zip[book]=strToU8(strFromU8(zip[book]).replace('name="Products"','name="English"').replace('繁體中文對照','繁體中文')
  .replace('</x:sheets>','<x:sheet name="简体中文" sheetId="3" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:id="rIdHans"/></x:sheets>'));
 zip[rel]=strToU8(strFromU8(zip[rel]).replace('</Relationships>','<Relationship Id="rIdHans" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="/xl/worksheets/sheet3.xml"/></Relationships>'));
 zip[types]=strToU8(strFromU8(zip[types]).replace('</Types>','<Override PartName="/xl/worksheets/sheet3.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>'));
 const path="xl/worksheets/sheet1.xml";
 const text=strFromU8(zip[path]);
 const local=(r:{name:string;name_zh_hant?:string|null;name_zh_hans?:string|null})=>t(r.name,r.name_zh_hant||r.name,r.name_zh_hans||r.name);
 const lists:Record<string,string[]>={
  C:t("House,Brand","自家,品牌","自家,品牌").split(","),
  K:t("Y,N,Unconfirmed","是,否,待確認","是,否,待确认").split(","),
  E:cats.data.map(local),H:mats.data.map(local),
  J:options.data.filter(x=>x.kind==="origin").map(local),R:options.data.filter(x=>x.kind==="unit").map(local)
 };
 const records:string[][]=[];
 if(products){
  if(!products.length||products.length>1000)throw Error("limit");
  const ordered=[...products].sort((a,b)=>(a.item_code||"").localeCompare(b.item_code||""));
  for(let i=0;i<ordered.length;i+=80){
   const batch=ordered.slice(i,i+80);
   const {data,error}=await supabase.from("products").select("*").in("id",batch.map(p=>p.id));
   if(error||data.length!==batch.length)throw Error("refresh");
   for(const item of batch){
    const p=data.find(r=>r.id===item.id)!;
    if(p.updated_at!==item.updated_at||!p.item_code||!item.primary_category||p.brand_id&&!item.brand_name)throw Error("refresh");
    const cat=cats.data.find(r=>r.id===item.primary_category?.id);
    const material=mats.data.find(r=>r.id===p.material_id);
    const option=(kind:string,value:string|null)=>{
      const entry=options.data.find(r=>r.kind===kind&&r.name===value);
      return entry?local(entry):value;
    };
    // Empty attachment cells keep the existing files. Never disclose private storage identifiers.
    records.push([p.item_code,p.name,lists.C[p.brand_id?1:0],item.brand_name,cat?local(cat):item.primary_category.name,
     p.size_text,p.description||p.description_en,material?local(material):item.material_name,p.material_content,option("origin",p.origin),
     p.recycled===null?"":lists.K[p.recycled?0:1],p.recycled_material,p.recycled_percent,"","","",p.moq_qty,
     p.moq_qty?option("unit",p.moq_unit):"",p.lead_time_min_days===p.lead_time_max_days?p.lead_time_max_days:"",
     p.name_zh_hant,p.name_zh_hans,p.description_zh_hant,p.description_zh_hans].map(x=>String(x??"")));
   }
  }
 }
 const na=t("N/A","不適用","不适用");
 const example=["DEMO-001","Round rim button",lists.C[0],na,t("Buttons","鈕扣","钮扣"),"18 mm","Round button with a raised rim.",t("Zinc Alloy","鋅合金","锌合金"),t("Zinc alloy","鋅合金","锌合金"),t("China","中國","中国"),lists.K[1],na,na,"front.jpg","back.jpg","rim.obj","500",t("pieces","件","件"),"14","圓邊鈕扣","圆边钮扣","圓形鈕扣，邊緣微微凸起。","圆形钮扣，边缘微微凸起。"];
 const entries=Object.entries(lists).sort(([a],[b])=>a.localeCompare(b)).filter(([,a])=>a.length);
 let refs="";
 for(let i=0;i<Math.max(...entries.map(([,a])=>a.length));i++){
  refs+='<x:row hidden="1" r="'+(1010+i)+'">'+entries.map(([k,a])=>a[i]?'<x:c r="'+k+(1010+i)+'" t="str"><x:v>'+escapeXml(a[i])+'</x:v></x:c>':"").join("")+'</x:row>';
 }
 const rules=entries.map(([k,a])=>'<x:dataValidation type="list" sqref="'+k+'5:'+k+'1004"><x:formula1>$'+k+'$1010:$'+k+'$'+(1009+a.length)+'</x:formula1></x:dataValidation>').join("");
 const header=text.slice(0,text.indexOf('<x:row r="1"')).replace('</x:cols>','<x:col min="22" max="23" width="44" customWidth="1"/></x:cols>');
 const xml=header+row(1,[t("Product import · * Required","產品匯入 · 星號為必填欄位","产品导入 · 星号为必填栏位")],3)
  +row(2,[t("Start on row 5. Use the same item code on all sheets. Enter shared details here only. Fill descriptions in all languages or leave all three blank.","第 4 列為範例，請從第 5 列填寫。相同貨號會更新現有產品。","第 4 行为示例，请从第 5 行填写。相同货号会更新现有产品。")],3)
  +row(3,labels.en.slice(0,19).map((s,i)=>s+([0,1,2,4].includes(i)?" *":"")),9)+row(4,example.slice(0,19),12)
  +records.map((values,i)=>row(i+5,values.slice(0,19),13)).join("")
  +text.slice(text.indexOf('<x:row r="'+(records.length===1000?1009:5+records.length)+'"'),text.indexOf('<x:row r="1009"'))+refs
  +'</x:sheetData><x:mergeCells><x:mergeCell ref="A1:S1"/><x:mergeCell ref="A2:S2"/></x:mergeCells><x:dataValidations count="'+entries.length+'">'+rules+'</x:dataValidations></x:worksheet>';
 zip[path]=strToU8(xml);
 for(const offset of [0,1]){
  const translated=(r:string[])=>[r[0],r[19+offset],r[21+offset]];
  const head=header.slice(0,header.indexOf("<x:cols>"))+'<x:cols><x:col min="1" max="1" width="22" customWidth="1"/><x:col min="2" max="2" width="38" customWidth="1"/><x:col min="3" max="3" width="90" customWidth="1"/></x:cols><x:sheetData>';
  zip["xl/worksheets/sheet"+(2+offset)+".xml"]=strToU8(head+
   row(1,[offset?"简体中文 · 产品翻译":"繁體中文 · 產品翻譯"],3)+
   row(2,[offset?"从第 5 行填写。货号须与英文表一致。描述须填写三种语言，或同时留空。":"從第 5 列填寫。貨號須與英文表一致。描述須填寫三種語言，或同時留空。"],3)+
   row(3,offset?["货号 *","产品名称 *","产品描述"]:["貨號 *","產品名稱 *","產品描述"],9)+
   row(4,translated(example),12)+records.map((v,i)=>row(i+5,translated(v),13)).join("")+
   '</x:sheetData><x:mergeCells count="2"><x:mergeCell ref="A1:C1"/><x:mergeCell ref="A2:C2"/></x:mergeCells></x:worksheet>');
 }
 const a=document.createElement('a');
 a.href=URL.createObjectURL(new Blob([new Uint8Array(zipSync(zip))],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}));
 a.download=(products?'WINCYC-products':'WINCYC-template')+'.xlsx'; a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
