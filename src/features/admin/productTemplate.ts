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

// The same single-sheet layout is used for all languages. Populate lists from current settings.
export async function downloadTemplate(language:AppLanguage){
 const t=(a:string,b:string,c:string)=>language==="en"?a:language==="zh-Hant"?b:c;
 const [base,cats,mats,options]=await Promise.all([
  fetch('/product-template.xlsx'),
  supabase.from("product_categories").select("*").eq("is_active",true),
  supabase.from("product_materials").select("*").eq("is_active",true),
  supabase.from("catalogue_options").select("*").eq("is_active",true)
 ]);
 if(!base.ok||!cats.data||!mats.data||!options.data)throw Error("template");
 const zip=unzipSync(new Uint8Array(await base.arrayBuffer()));
 // Remove the legacy translation key sheet; all three files now have native headings.
 delete zip["xl/worksheets/sheet2.xml"];
 zip["xl/workbook.xml"]=strToU8(strFromU8(zip["xl/workbook.xml"])
  .replace(/<x:sheet [^>]*sheetId="2"[^>]*\/>/,"").replace('name="Products"','name="'+t("Products","產品","产品")+'"'));
 for(const k of ["xl/_rels/workbook.xml.rels","[Content_Types].xml"]){
  zip[k]=strToU8(strFromU8(zip[k]).replace(/<[^>]*sheet2\.xml[^>]*\/>/g,""));
 }
 const path="xl/worksheets/sheet1.xml";
 const text=strFromU8(zip[path]);
 const local=(r:{name:string;name_zh_hant?:string|null;name_zh_hans?:string|null})=>t(r.name,r.name_zh_hant||r.name,r.name_zh_hans||r.name);
 const lists:Record<string,string[]>={
  C:t("House,Brand","自家,品牌","自家,品牌").split(","),
  K:t("Y,N,Unconfirmed","是,否,待確認","是,否,待确认").split(","),
  E:cats.data.map(local),H:mats.data.map(local),
  J:options.data.filter(x=>x.kind==="origin").map(local),R:options.data.filter(x=>x.kind==="unit").map(local)
 };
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
  +row(2,[t("Example on row 4. Start on row 5. Matching item codes update existing products.","第 4 列為範例，請從第 5 列填寫。相同貨號會更新現有產品。","第 4 行为示例，请从第 5 行填写。相同货号会更新现有产品。")],3)
  +row(3,labels[language].map((s,i)=>s+([0,1,2,4].includes(i)?" *":"")),9)+row(4,example,12)
  +text.slice(text.indexOf('<x:row r="5"'),text.indexOf('<x:row r="1009"'))+refs
  +'</x:sheetData><x:mergeCells><x:mergeCell ref="A1:W1"/><x:mergeCell ref="A2:W2"/></x:mergeCells><x:dataValidations count="'+entries.length+'">'+rules+'</x:dataValidations></x:worksheet>';
 zip[path]=strToU8(xml);
 const a=document.createElement('a');
 a.href=URL.createObjectURL(new Blob([new Uint8Array(zipSync(zip))],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}));
 a.download='WINCYC-'+language+'.xlsx'; a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
