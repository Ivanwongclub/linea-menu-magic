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
    const requested = [cells[13], ...cells[14].split(/[,;\n]/)].map(v=>v.trim()).filter(Boolean);
    for (const name of requested) {
      const files = images.filter(f=>f.name.toLowerCase()===name.toLowerCase());
      if (files.length!==1 || entry.matched.includes(files[0]) || !/^image\/(jpeg|png|webp)$/.test(files[0].type)) entry.error="photo";
      else entry.matched.push(files[0]);
    }
    rows.push(entry);
  }
  if (!valid || !rows.length) throw Error("format");
  return rows;
}
