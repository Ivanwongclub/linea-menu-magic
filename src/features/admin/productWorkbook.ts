import { unzipSync, strFromU8 } from "fflate";
import { randomUUID } from "@/lib/uuid";

import {labels} from "./productTemplate";
const headings=labels.en;
export type ImportLine = {
  previous?: (string|number|null)[]; prior?: string[]; line: number; cells: string[]; id: string; photos: string[]; matched: File[];
  error?: string; existing?: boolean; active?: boolean; model?: string; stamp?: string;
};

export async function readProducts(file: File, images: File[]): Promise<ImportLine[]> {
  if (!/\.xlsx$/i.test(file.name) || file.size > 8_000_000) throw Error("format");
  let total = 0;
  const parts = unzipSync(new Uint8Array(await file.arrayBuffer()), { filter: entry => {
    if (!["xl/sharedStrings.xml","xl/worksheets/sheet1.xml"].includes(entry.name)) return false;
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
  let valid = false;
  for (const row of tags(xml("xl/worksheets/sheet1.xml"), "row")) {
    const line = Number(row.getAttribute("r"));
    if (line < 3 || line === 4 || line > 1004) continue;
    const cells = headings.map(()=>"");
    for (const cell of tags(row,"c")) {
      const ref = cell.getAttribute("r") || "";
      if (!/^[A-W]\d+$/.test(ref)) continue;
      if (tags(cell,"f").length) throw Error("formula");
      const v = tags(cell,"v")[0]?.textContent ?? "";
      const type = cell.getAttribute("t");
      cells[ref.charCodeAt(0)-65] = (type==="s" ? strings[Number(v)] : type==="inlineStr" ? cell.textContent : v)?.trim() ?? "";
    }
    if (line===3) {
      const names=cells.map(s=>s.replace(/\s*\*$/,""));
      valid=Object.values(labels).some(set=>set.every((name,i)=>names[i]===name)) ||
        (!names[21]&&!names[22]&&headings.slice(0,21).every((name,i)=>names[i]===name));
      continue;
    }
    if (!cells.some(Boolean)) continue;
    const entry: ImportLine = {line,cells,id:randomUUID(),photos:[],matched:[]};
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
  if (!valid || !rows.length) throw Error("format");
  return rows;
}
