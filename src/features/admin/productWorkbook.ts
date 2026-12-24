import { unzipSync, strFromU8 } from "fflate";
import { randomUUID } from "@/lib/uuid";

import {labels} from "./productTemplate";
const headings=labels.en;
export type ImportLine = {
  previous?: (string|number|null)[]; prior?: string[]; line: number; cells: string[]; id: string; photos: string[]; matched: File[];
  issues?:string[]; error?: string; existing?: boolean; active?: boolean; model?: string; stamp?: string;
};

export async function readProducts(file: File, images: File[]): Promise<ImportLine[]> {
  if (!/\.xlsx$/i.test(file.name) || file.size > 8_000_000) throw Error("format");
  let total = 0;
  const parts = unzipSync(new Uint8Array(await file.arrayBuffer()), { filter: entry => {
    if (!["xl/sharedStrings.xml","xl/workbook.xml","xl/_rels/workbook.xml.rels"].includes(entry.name)&&!/^xl\/worksheets\/sheet\d+\.xml$/.test(entry.name)) return false;
    total += entry.originalSize;
    if (total > 16000000) throw Error("format");
    return true;
  }});
  function xml(path: string) {
    const text = strFromU8(parts[path]);
    if (/<!DOCTYPE/i.test(text)) throw Error("format");
    const doc = new DOMParser().parseFromString(text, "application/xml");
    if (doc.querySelector("parsererror")) throw Error("format");
    return doc;
  }
  const tags = (root: Document | Element, name: string) => Array.from(root.getElementsByTagNameNS("*", name));
  const strings = parts["xl/sharedStrings.xml"] ? tags(xml("xl/sharedStrings.xml"), "si").map(n=>n.textContent) : [];
  const rows: ImportLine[] = [];
  const book=tags(xml("xl/workbook.xml"),"sheet");
  const relations=tags(xml("xl/_rels/workbook.xml.rels"),"Relationship");
  const tabs=["English","繁體中文","简体中文"];
  if(book.length!==3)throw Error("tabs");
  const entries=new Map<string,ImportLine>();
  const indices=[[0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18],[0,19,21],[0,20,22]];
  const locations=new Map<string,number[]>();
  for(const [index,tab] of tabs.entries()){
    const sheet=book.find(x=>x.getAttribute("name")===tab);
    const id=sheet?.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships","id");
    const target=relations.find(x=>x.getAttribute("Id")===id)?.getAttribute("Target");
    if(!target)throw Error("tabs");
    const path=target.startsWith("/")?target.slice(1):"xl/"+target;
    const legacy=[headings.slice(0,19),["貨號","產品名稱","產品描述"],["货号","产品名称","产品描述"]][index];
    let expected=index?labels[index===1?"zh-Hant":"zh-Hans"].slice(0,19).map(v=>v.replace("英文","")):legacy;
    let valid=false;
    for(const row of tags(xml(path),"row")){
      const line=Number(row.getAttribute("r"));
      if(line<3||line===4||row.getAttribute("hidden")==="1"&&line>=1010)continue;
      const values=expected.map(()=>"");
      for(const cell of tags(row,"c")){
        const ref=cell.getAttribute("r")||"";
        if(tags(cell,"f").length)throw Error("formula");
        const v=tags(cell,"v")[0]?.textContent??"";
        const type=cell.getAttribute("t");
        const text=(type==="s"?strings[Number(v)]:type==="inlineStr"?cell.textContent:v)?.trim()??"";
        if(!text)continue;
        if(!/^[A-S]\d+$/.test(ref)||ref.charCodeAt(0)-65>=values.length||line>1004)throw Error("format");
        values[ref.charCodeAt(0)-65]=text;
      }
      if(line===3){
        if(index && values[2]===legacy[2]) expected=legacy;
        valid=expected.every((x,i)=>x===values[i].replace(/\s*\*$/,""));
        continue;
      }
      if(!values.some(Boolean))continue;
      const key=values[0].toLowerCase()||"\0"+tab+line;
      let entry=entries.get(key);
      if(!entry){
        entry={line,id:randomUUID(),cells:headings.map(()=>""),photos:[],matched:[],issues:[]};
        entries.set(key,entry);locations.set(key,[]);
      }
      const at=locations.get(key)!;
      if(at[index]){entry.issues!.push(tab+" · "+line+" · duplicate");continue}
      at[index]=line;
      if(!index)entry.line=line;
      if(index && values.length===19){
        expected.forEach((label,i)=>{
          if(i!==0 && i!==1 && i!==6 && values[i]!==entry!.cells[i])
            entry!.issues!.push(tab+" · "+line+" · "+label+" · mismatch");
        });
        values[2]=values[6];
      }
      indices[index].forEach((field,i)=>{entry!.cells[field]=values[i]});
      if(!values[0]||!values[1]||(!index&&(!values[2]||!values[4]||(["brand","品牌"].includes(values[2].toLowerCase())&&!values[3]))))
        entry.issues!.push(tab+" · "+line+" · required");
    }
    if(!valid)throw Error("tabs");
  }
  for(const [key,entry] of entries){
    const {cells}=entry,at=locations.get(key)!;
    tabs.forEach((tab,i)=>{
      if(!at[i])entry.issues!.push(tab+" · missing");
      else if([6,21,22].some(j=>cells[j])&&!cells[[6,21,22][i]])entry.issues!.push(tab+" · "+at[i]+" · description");
    });
    // Explicit filenames take priority. Otherwise accept SKU, SKU-main and SKU-01 etc.
    if(!cells[13]&&!cells[14]&&cells[0]){
      const sku=cells[0].toLowerCase();
      const hits=images.flatMap(file=>{
        const stem=file.name.replace(/\.(png|jpe?g|webp)$/i,"").toLowerCase();
        if(!stem.startsWith(sku))return [];
        const suffix=stem.slice(sku.length);
        if(!suffix||/^[-_]main$/.test(suffix))return [{file,rank:-1}];
        return /^[-_]\d+$/.test(suffix)?[{file,rank:Number(suffix.slice(1))}]:[];
      }).sort((a,b)=>a.rank-b.rank);
      if(hits.some((h,i)=>i>0&&hits[i-1].rank===h.rank))entry.error="photo";
      if(hits.length){
        cells[13]=hits[0].file.name;
        cells[14]=hits.slice(1).map(h=>h.file.name).join(",");
      }
    }
    const requested = [cells[13], ...cells[14].split(/[,;\n]/)].map(v=>v.trim()).filter(Boolean);
    for (const name of requested) {
      const files = images.filter(f=>f.name.toLowerCase()===name.toLowerCase());
      if (files.length!==1 || entry.matched.includes(files[0]) || !/^image\/(jpeg|png|webp)$/.test(files[0].type)) entry.error="photo";
      else entry.matched.push(files[0]);
    }
    rows.push(entry);
  }
  const used=new Set<File>();
  for(const row of rows)for(const file of row.matched){
    if(used.has(file))row.error="photo";
    used.add(file);
  }
  if(images.some(file=>!used.has(file)))throw Error("unmatched");
  if (!rows.length||rows.length>1000) throw Error("format");
  return rows;
}
