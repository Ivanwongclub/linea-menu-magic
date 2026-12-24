import {randomUUID} from "@/lib/uuid";
import {Changes,TemplateButtons} from "./ImportTools";
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useI18n } from "@/features/i18n/I18nProvider";
import { supabase } from "@/integrations/supabase/client";
import { resizeImage } from "@/features/images/resizeImage";
import type { Json } from "@/integrations/supabase/types";
import { readProducts, type ImportLine } from "./productWorkbook";

async function resolve(rows: ImportLine[], action: string) {
  const {data,error}=await supabase.rpc("import_products",{
    rows_in:rows.map(({matched,...row})=>row) as Json, action_in:action
  });
  if(error)throw error;
  return data as unknown as ImportLine[];
}

async function digest(blob: Blob) {
  const bytes = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
  return Array.from(new Uint8Array(bytes), n=>n.toString(16).padStart(2,"0")).join("");
}

function ImportPhoto({file}:{file:File}){
  const [src,set]=useState("");
  useEffect(()=>{
    const url=URL.createObjectURL(file);
    set(url);
    return ()=>URL.revokeObjectURL(url);
  },[file]);
  return <img loading="lazy" alt="" src={src||undefined} className="inline-block h-12 w-12 object-contain rounded bg-stone-50 mr-2"/>;
}

export function ProductImport() {
  const {language}=useI18n();
  const t=(en:string,tw:string,cn:string)=>language==="en"?en:language==="zh-Hans"?cn:tw;
  const errors:Record<string,string>={
    changed:t("Resolve saved edits first","請先處理已儲存的修改","请先处理已保存的修改"),
    required:t("Check code and name","請檢查貨號及名稱","请检查货号及名称"),
    format:t("Use the template. Enter rows 5–1004, up to 8 MB.","請使用範本第 5 至 1004 列，檔案上限 8 兆位元組。","请使用模板第 5 至 1004 行，文件上限 8 兆字节。"),
    formula:t("Paste values, not formulas","請貼上數值，移除公式","请粘贴数值，移除公式"),
    mismatch:t("Does not match English sheet","與英文表不符","与英文表不符"),
    duplicate:t("Duplicate code","貨號重複","货号重复"),
    brand:t("Check type and active brand","檢查類型及已啟用品牌","检查类型及已启用品牌"),
    scope:t("Cannot change ownership here","不可更改所屬品牌","不可更改所属品牌"),
    category:t("Unknown category","找不到類別","找不到类别"),
    material:t("Unknown material","找不到材質","找不到材质"),
    options:t("Check origin or unit","請檢查產地或單位","请检查产地或单位"),
    recycle:t("Check recycled material and percentage (1–100)","請檢查再生材料及百分比","请检查再生材料及百分比"),
    number:t("Check quantity or days","請檢查數量或天數","请检查数量或天数"),
    operator:t("Artwork permission required","需要素材管理權限","需要素材管理权限"),
    artwork:t("Check published file name and ownership","請確認素材已發布、檔名唯一且可用","请确认素材已发布、文件名唯一且可用"),
    linked:t("Model already linked","模型已關聯，請覆核","模型已关联，请复核"),
    active:t("Check product status","請檢查產品狀態","请检查产品状态"),
    tabs:t("Use the three sheets in the current template.","請使用新版範本的三張工作表。","请使用新版模板的三张工作表。"),
    missing:t("Item code missing on sheet","工作表缺少此貨號","工作表缺少此货号"),
    description:t("Description missing","缺少描述","缺少描述"),
    unmatched:t("Some images have no matching item. Check filenames.","有圖片未能配對，請檢查檔名。","有图片未能配对，请检查文件名。"),
    photo:t("Missing, duplicate or unsupported photo","圖片缺失、重複或格式不符","图片缺失、重复或格式不符"),
  };
  const cache=useQueryClient();
  const [file,setFile]=useState<File>();
  const [images,setImages]=useState<File[]>([]);
  const [rows,setRows]=useState<ImportLine[]>([]);
  const [busy,setBusy]=useState(false);
  const [note,setNote]=useState("");
  const [done,setDone]=useState(false);
  const reset=()=>{setRows([]);setNote("");setDone(false)};
  const problem=rows.filter(row=>row.error).length;
  const title=t("Import Excel","匯入試算表","导入电子表格");
  const issueText=(r:ImportLine)=>r.issues?.length?r.issues.map(msg=>{
    const fields=msg.split(" · ");
    const key=fields.pop()!;
    return [...fields,errors[key]||key].join(" · ");
  }).join(" / "):r.error?.split(",").map(key=>errors[key]||errors.required).join(" · ");
  async function check(){
    if(!file)return;
    reset();setBusy(true);
    try{
      const lines=await readProducts(file,images);
      if(lines.some(r=>r.issues?.length)){
        setRows(lines.filter(r=>r.issues?.length).map(r=>({...r,error:"sheet"})));
        return;
      }
      const results=await resolve(lines,"check");
      setRows(lines.map((line,i)=>({...line,...results[i],error:[line.error,results[i].error].filter(Boolean).join(",")})));
    } catch(e){ setNote(e instanceof Error && errors[e.message] || errors.format) }
    finally{setBusy(false)}
  }
  async function save(action:"draft"|"publish"){
    if(action==="publish"&&!confirm(t("Publish all listed changes now?","確認發布清單內所有變更？","确认发布清单内所有更改？")))return;
    setBusy(true);
    const uploaded:string[]=[];
    const bucket=supabase.storage.from("catalogue-photos");
    let committing=false;
    try{
      const batch=[];
      for(const row of rows){
        const photos:string[]=[];
        const existing = new Map<string,string>();
        for(const url of row.prior ?? []){
          if(!url.startsWith("catalogue-photo:images/"+row.id+"/"))continue;
          const stored=url.slice("catalogue-photo:".length);
          const hash=stored.match(/([a-f0-9]{64})[.]/)?.[1];
          if(hash)existing.set(hash,stored);
        }
        for(const file of row.matched){
          setNote(t("Uploading","上載中","上传中")+" · "+file.name);
          // Compare original bytes before canvas encoding, which can vary by browser.
          const hash=await digest(file);
          if(existing.has(hash)){
            const stored=existing.get(hash)!;
            if(!photos.includes(stored))photos.push(stored);
            continue;
          }
          const img=await resizeImage(file);
          const path="images/"+row.id+"/"+randomUUID()+"-"+hash+"."+img.ext;


          const {error}=await bucket.upload(path,img.blob,{contentType:img.contentType,cacheControl:"0"});
          if(error)throw error;
          existing.set(hash,path);
          uploaded.push(path);photos.push(path);
        }
        batch.push({...row,photos});
      }
      committing=true;
      await resolve(batch,action);
      if(action==="draft"){
        const saved=await resolve(batch,"check");
        setRows(rows.map((row,i)=>({...row,...saved[i]})));
      }
      setDone(action==="publish");
      setNote((action==="publish"?t("Published","已發布","已发布"):t("Drafts saved","已儲存草稿","已保存草稿"))+" · "+rows.length);
      void cache.invalidateQueries();
    }catch(e){
      if(uploaded.length && (!committing || (e as {code?:string}).code))await bucket.remove(uploaded);
      setNote(t("Check product status and refresh preview before retrying.","請核對產品狀態，重新預覽後再試。","请核对产品状态，重新预览后再试。"));
    }finally{setBusy(false)}
  }
  return <Dialog onOpenChange={open=>{if(open){reset();setFile(undefined);setImages([])}}}>
    <DialogTrigger asChild><Button variant="outline" size="sm" disabled={busy}>{title}</Button></DialogTrigger>
    <DialogContent className="max-w-4xl max-h-[90vh] overflow-auto">
      <DialogTitle>{title}</DialogTitle>
      <TemplateButtons />
      <p className="text-sm">{t("Use identical codes on all three sheets from row 5. Fill all three descriptions or leave all blank. Matching codes update products. Blank optional fields keep existing data. Use published model filenames.","三表從第 5 列填寫相同貨號，描述須三語齊全或全部留空。相同貨號更新產品，選填欄留空保留原值。素材請填已發布的檔名。","三表从第 5 行填写相同货号，描述须三语齐全或全部留空。相同货号更新产品，选填栏留空保留原值。素材请填已发布的文件名。")}</p>
      <p className="text-xs text-muted-foreground">{t("Auto-match by item code. Use 001.jpg for the main photo and 001-01.jpg for the next.","按貨號配圖。主圖用 001.jpg，附圖用 001-01.jpg，依此類推。","按货号配图。主图用 001.jpg，附图用 001-01.jpg，依此类推。")}</p>
      <fieldset disabled={busy} className="flex gap-4 flex-wrap text-sm">
        <label>{t("Workbook","試算表","电子表格")}<input className="block" type="file" accept=".xlsx" onChange={e=>{reset();setFile(e.target.files?.[0])}}/></label>
        <label>{t("Select matching images","選取配對圖片","选择配对图片")}<input className="block" type="file" accept="image/png,image/jpeg,image/webp" multiple onChange={e=>{reset();setImages(Array.from(e.target.files||[]))}}/></label>
        <Button disabled={!file||busy} onClick={check}>{t("Preview","預覽","预览")}</Button>
      </fieldset>
      {!!rows.length&&<>
        <strong>{rows.length} {t("products","款產品","款产品")} · {problem} {t(problem===1?"issue":"issues","項問題","项问题")}</strong>
        <div className="max-h-[37vh] overflow-auto"><table className="w-full text-sm text-left"><thead className="sticky top-0 bg-stone-100"><tr>
          {[t("Row","列","行"),t("Product","產品","产品"),t("Access","權限","权限"),t("Images","圖片","图片"),t("Model","模型","模型"),t("Action","操作","操作")].map(h=><th key={h} className="p-2">{h}</th>)}
        </tr></thead><tbody>{rows.map(r=><tr className="border-b" key={r.line}>
          <td>{r.line}</td><td className="py-2">{r.cells[0]}<br/>{r.cells[1]}</td>
          <td>{["house","自家"].includes(r.cells[2].toLowerCase())?t("House","自家","自家"):r.cells[3]}</td>
          <td>{r.matched.length?<details><summary className="cursor-pointer"><ImportPhoto file={r.matched[0]}/>{r.matched.length} · {r.matched[0].name}</summary>
          {r.matched.map((f,i)=><button type="button" key={f.name} disabled={!i||busy||done} className="flex my-1 items-center text-left underline disabled:no-underline" onClick={()=>{
            const matched=[f,...r.matched.filter(x=>x!==f)],cells=r.cells.slice();
            cells[13]=f.name;cells[14]=matched.slice(1).map(x=>x.name).join(",");
            setRows(rows.map(x=>x===r?{...r,matched,cells}:x));
          }}><ImportPhoto file={f}/>{i?t("Make primary","設為主圖","设为主图"):t("Primary","主圖","主图")} · {f.name}</button>)}</details>:0}</td><td>{r.cells[15]||"—"}</td>
          <td className={r.error?"text-red-700":"text-teal-800"}>{r.error?issueText(r):r.existing?t("Update","更新","更新"):t("Create","新增","新增")}<Changes row={r}/></td>
        </tr>)}</tbody></table></div>
        {!done&&<div className="flex gap-3 justify-end items-center">
          {rows.some(r=>r.active)&&<small>{t("Published items require Publish.","已上架產品請直接發布更新。","已上架产品请直接发布更新。")}</small>}
          <Button variant="outline" disabled={busy||!!problem||rows.some(r=>r.active)} onClick={()=>save("draft")}>{t("Save drafts","儲存草稿","保存草稿")}</Button>
          <Button disabled={busy||!!problem} onClick={()=>save("publish")}>{t("Publish all","全部發布","全部发布")}</Button>
        </div>}
      </>}
      {problem>0&&<Button variant="outline" onClick={()=>{
        const result=rows.filter(r=>r.error).map(r=>[r.line,r.cells[0],issueText(r)].join(" — ")).join("\n");
        const link=document.createElement("a");link.href=URL.createObjectURL(new Blob([result],{type:"text/plain;charset=utf-8"}));
        link.download="import-errors.txt";link.click();setTimeout(()=>URL.revokeObjectURL(link.href),10000)
      }}>{t("Download errors","下載錯誤報告","下载错误报告")}</Button>}
      <p role="status">{note}</p>
    </DialogContent>
  </Dialog>
}
