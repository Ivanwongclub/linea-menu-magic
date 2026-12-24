import {useState} from "react";
import {useQueryClient} from "@tanstack/react-query";
import {toast} from "sonner";
import {useI18n} from "@/features/i18n/I18nProvider";
import {Button} from "@/components/ui/button";
import {Dialog,DialogContent,DialogTitle,DialogTrigger} from "@/components/ui/dialog";
import {supabase} from "@/integrations/supabase/client";
import {downloadTemplate,labels} from "./productTemplate";
import type {ImportLine} from "./productWorkbook";

function useWords(){
 const {language}=useI18n();
 return (a:string,b:string,c:string)=>language==="en"?a:language==="zh-Hant"?b:c;
}

export function TemplateButtons(){
 const t=useWords();
 return <div className="flex flex-wrap items-center gap-1 text-xs">
  <span>{t("Excel templates · examples included","試算表範本（含範例）","电子表格模板（含示例）")}</span>
  {(["en","zh-Hant","zh-Hans"] as const).map((l,i)=><Button key={l} type="button" variant="outline" size="sm"
    onClick={()=>downloadTemplate(l).catch(()=>toast.error(t("Download failed","下載失敗","下载失败")))}>
    {[t("English","英文","英文"),"繁體","简体"][i]}</Button>)}
 </div>
}

export function Changes({row}:{row:ImportLine}){
 const t=useWords(),{language}=useI18n();
 const diffs=row.cells.map((s,i)=>({s,i,from:String(row.previous?.[i]??"")}))
 .filter(({s,i,from})=>s && ![0,2,3].includes(i) && s!==from);
 if(!row.existing || row.error)return null;
 return diffs.length?<details className="max-w-md"><summary className="cursor-pointer underline">{t("Compare","比較","比较")} ({diffs.length})</summary>
 {diffs.map(({i,s,from})=><div key={i} className="border-t py-2 break-all text-foreground">
  <b>{labels[language][i]}</b>
  <div className="text-muted-foreground">{t("Current","目前","当前")} · {from||"—"}</div>
  <div className="text-teal-800">{t("Incoming","匯入","导入")} · {s}</div>
 </div>)}</details>:<small className="block text-muted-foreground">{t("No field changes","欄位無變更","字段无变更")}</small>
}

type Batch={id:string;time:string;action:string;undone:string|null;codes:string[]};
export function ImportHistory(){
 const t=useWords(),cache=useQueryClient();
 const [rows,set]=useState<Batch[]>([]),[pending,ask]=useState(""),[busy,wait]=useState(false);
 async function refresh(id?:string){
  wait(true);
  try{
   const {data,error}=await supabase.rpc("import_history",{undo:id??null});
   if(error)throw error;
   set(data as unknown as Batch[]);
   if(id){void cache.invalidateQueries();toast.success(t("Batch restored","已整批還原","已整批还原"))}
  }catch{toast.error(t("Could not complete. Check later edits or drafts.","操作未完成，請檢查後續修改或草稿。","操作未完成，请检查后续修改或草稿。"))}
  finally{wait(false);ask("")}
 }
 return <Dialog onOpenChange={o=>{ask("");if(o)void refresh()}}>
  <DialogTrigger asChild><Button variant="outline" size="sm">{t("Import history","匯入歷史","导入历史")}</Button></DialogTrigger>
  <DialogContent className="max-h-[80vh] overflow-auto"><DialogTitle>{t("Recent imports","最近匯入","最近导入")}</DialogTitle>
  <p className="text-sm">{t("Restore previous data. New products become private drafts. Later edits block the entire restore.","還原舊資料，新產品轉為未公開草稿。如有後續修改，整批停止還原。","还原旧数据，新产品转为未公开草稿。如有后续修改，整批停止还原。")}</p>
  {!rows.length&&!busy&&t("No imports","尚無紀錄","暂无记录")}
  {rows.map(r=><div key={r.id} className="border-t pt-3 text-sm">
   {new Date(r.time).toLocaleString()} · {r.action==="publish"?t("Published","發布","发布"):t("Draft","草稿","草稿")} · {r.codes.length}
   <details><summary className="cursor-pointer">{r.codes.slice(0,3).join(", ")}</summary>{r.codes.join(", ")}</details>
   {r.undone?t("Restored","已還原","已还原"):<Button size="sm" disabled={busy} onClick={()=>pending===r.id?refresh(r.id):ask(r.id)}>
    {pending===r.id?t("Confirm restore","確認還原","确认还原"):t("Restore batch","整批還原","整批还原")}</Button>}
  </div>)}</DialogContent>
 </Dialog>
}
export function ExportProducts({products}:{products:import("./hooks/useAdminProducts").AdminProductRow[]}){
 const t=useWords(),{language}=useI18n();
 const [busy,set]=useState(false);
 const [locale,choose]=useState(language);
 return <Dialog onOpenChange={o=>{if(o)choose(language)}}>
  <DialogTrigger asChild><Button size="sm" variant="outline">{t("Export Excel","匯出試算表","导出电子表格")}</Button></DialogTrigger>
  <DialogContent>
   <DialogTitle>{t("Export current results","匯出目前結果","导出当前结果")} · {products.length}</DialogTitle>
   <p className="text-sm">{t("All three languages are included. Blank file fields and lead-time ranges are preserved on import.","包含三語名稱及描述。檔案及交期範圍欄留空，重新匯入時沿用原值。","包含三语名称及描述。文件及交期范围栏留空，重新导入时沿用原值。")}</p>
   <div className="flex gap-2">{(["en","zh-Hant","zh-Hans"] as const).map((l,i)=><Button key={l} aria-pressed={locale===l} variant={locale===l?"default":"outline"} onClick={()=>choose(l)}>{[t("English","英文","英文"),"繁體","简体"][i]}</Button>)}</div>
   {products.length>1000&&t("Filter to 1,000 or fewer","請篩選至一千款以內","请筛选至一千款以内")}
   <Button disabled={busy||products.length>1000||!products.length} onClick={async()=>{
    set(true);
    try{await downloadTemplate(locale,products)}
    catch{toast.error(t("Refresh and check item codes, categories and brands.","請重新整理，檢查貨號、分類及品牌。","请刷新，检查货号、分类及品牌。"))}
    finally{set(false)}
   }}>{t("Download","下載","下载")}</Button>
  </DialogContent>
 </Dialog>
}
