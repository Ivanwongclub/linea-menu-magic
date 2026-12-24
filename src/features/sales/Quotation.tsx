import {DesignViews} from "./Specification";
import {decorationDetails} from "./decorationDetails";
import {finishSummary} from "./finishSummary";
import { createContext, useContext, useState, useEffect, useRef } from "react";
import { useI18n } from "@/features/i18n/I18nProvider";
import { Dialog, DialogTrigger, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import type { Ticket, Quote } from "./Sales";
import sheetStyle from "./quotation.css?inline";

export const QuoteAccess = createContext<() => Promise<boolean>>(async () => false);
const hkDate = (s: string, language: string) =>
  new Intl.DateTimeFormat(language==="en"?"en-GB":language, { dateStyle: "medium", timeZone: "Asia/Hong_Kong" }).format(new Date(s));

export function Quotation({ ticket, quote, issued }: { ticket: Ticket; quote: Quote; issued?: string }) {
  const {language}=useI18n();
  const tr=(en:string,tw:string,cn=tw)=>language==="en"?en:language==="zh-Hans"?cn:tw;
  const verify = useContext(QuoteAccess);
  const [open, setOpen] = useState(false);
  const [blocked, setBlocked] = useState(false);
  async function authorize() {
    const valid = await verify().catch(() => false);
    setBlocked(!valid);
    if (!valid) setOpen(false);
    return valid;
  }
  const printFrame = useRef<HTMLIFrameElement | null>(null);
  useEffect(() => () => printFrame.current?.remove(), []);
  const sheet = useRef<HTMLDivElement>(null);
  const code = ticket.ref + "-Q" + String(quote.number).padStart(2, "0");
  const item = ticket.name || ticket.product || tr("Custom request", "訂製要求", "订制要求");
  const contact = ticket.contact;
  const snapshot=ticket.snapshot;
  const decorations=decorationDetails(snapshot?.recipe?.layers??[],snapshot?.recipe?.hidden_groups);
  const money = quote.total.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  async function print() {
    if (!await authorize() || !sheet.current) return;
    // Copy only the rendered sheet. Never print the portal, private notes or guest URL.
    printFrame.current?.remove();
    const frame = document.createElement("iframe");
    printFrame.current = frame;
    frame.title = tr("Print quotation", "列印報價單", "列印报价单");
    frame.style.cssText = "position:fixed;left:-10000px;top:0;width:210mm;height:297mm;border:0";
    document.body.appendChild(frame);
    const doc = frame.contentDocument!,
      win = frame.contentWindow!;
    doc.title = (issued ? "" : tr("DRAFT-","草稿-")) + code;
    const style = doc.createElement("style");
    style.textContent = "@page {size:A4;margin:20mm 17mm} body {margin:0}" + sheetStyle;
    doc.head.append(style);
    doc.body.append(sheet.current.cloneNode(true));
    win.addEventListener("afterprint", () => setTimeout(() => frame.remove(), 0), { once: true });
    setTimeout(() => frame.remove(), 120000);
    const trigger = document.activeElement;
    await Promise.all(Array.from(doc.images).map(image=>image.decode()));
    win.print();
    if (trigger instanceof HTMLElement) trigger.focus();
  }
  return (
    <Dialog open={open} onOpenChange={next => {
      if (!next) setOpen(false);
      else void authorize().then(setOpen);
    }}>
      {blocked && <span role="alert">{tr("Refresh to check access.","請重新整理並確認權限。","请刷新并确认权限。")}</span>}
      <DialogTrigger asChild>
        <button type="button" className="font-semibold underline underline-offset-4 text-teal-900">
          {issued ? tr("Preview PDF", "預覽報價單", "预览报价单") : tr("Preview draft", "預覽草稿", "预览草稿")}
        </button>
      </DialogTrigger>
      <DialogContent className="quotation-dialog max-w-[min(920px,98vw)] max-h-[95vh] flex flex-col gap-3 bg-stone-100 p-4">
        <div className="flex flex-wrap items-center justify-between pr-8 gap-2">
          <div>
            <DialogTitle>{code}</DialogTitle>
            <DialogDescription>{tr("Use A4 and turn off browser headers and footers.", "請選用Ａ４直向紙張，並關閉瀏覽器頁首及頁尾。", "请选择Ａ４纵向纸张，并关闭浏览器页首及页尾。")}</DialogDescription>
          </div>
          <Button type="button" onClick={print}>
            {tr("Print / Save PDF", "列印或另存報價單", "打印或另存报价单")}
          </Button>
        </div>
        <div className="overflow-auto">
          <style>{sheetStyle}</style>
          <div ref={sheet} className="winc-sheet">
            <div className="sheet-head">
              <div>
                <b>WIN-CYC</b>
                {language==="en" && <div>GROUP LIMITED</div>}
              </div>
              <div>
                <strong>{issued ? tr("Quotation", "報價單", "报价单") : tr("Internal draft", "內部草稿", "内部草稿")}</strong>
                <div>{code}</div>
              </div>
            </div>
            <div className="sheet-parties">
              <div>
                <small>{tr("Prepared for", "收件人", "收件人")}</small>
                <h2>{contact.company || contact.name}</h2>
                {contact.company && <div>{contact.name}</div>}
                <div>{contact.email}</div>
              </div>
              <div>
                <small>{issued ? tr("Issued", "發出日期", "发出日期") : tr("Status", "狀態", "状态")}</small>
                <b>{issued ? hkDate(issued, language) : tr("Not issued", "尚未發出", "尚未发出")}</b>
                <small>{tr("Valid through · Hong Kong", "有效期至（香港時間）", "有效期至（香港时间）")}</small>
                <b>{hkDate(quote.until, language)}</b>
              </div>
            </div>
            <table>
              <thead>
                <tr>
                  <th>{tr("Product / Design", "產品或設計", "产品或设计")}</th>
                  <th>{tr("Qty (pcs)", "數量（件）", "数量（件）")}</th>
                  <th>{tr("Unit (", "單價（", "单价（")}{quote.currency})</th>
                  <th>{tr("Amount", "金額", "金额")}</th>
                </tr>
              </thead>
              <tbody>
                {quote.lines?.length ? quote.lines.map(line=><tr key={line.code}>
                  <td><b>{line.code}</b>
                    <div>{tr("Requested","詢價數量","询价数量")} {line.requested} · {tr("Minimum order","最低訂購量","最低订购量")} {line.moq}</div>
                  </td>
                  <td>{line.quantity.toLocaleString("en-GB")}</td>
                  <td>{line.price.toLocaleString("en-GB",{minimumFractionDigits:2,maximumFractionDigits:4})}</td>
                  <td>{line.amount.toLocaleString("en-GB",{minimumFractionDigits:2,maximumFractionDigits:2})}</td>
                </tr>) : <tr>
                  <td>
                    <b>{item}</b>
                    {ticket.snapshot && <div>{tr("Finish","表面處理","表面处理")} {finishSummary(ticket.snapshot)} · {tr("Layers","圖層","图层")} {ticket.snapshot.recipe?.layers?.length??0}
                    {ticket.snapshot.production && <div>{tr("Production revision","生產版本","生产版本")} {ticket.snapshot.production.revision} · {tr("Linked","聯動","联动")} {ticket.snapshot.production.linked} · {tr("Fixed","固定")} {ticket.snapshot.production.fixed}</div>}</div>}
                    {ticket.name && ticket.product && <div>{ticket.product}</div>}
                    <div>{tr("Enquiry", "查詢編號", "查询编号")} {ticket.ref}</div>
                  </td>
                  <td>{quote.quantity.toLocaleString("en-GB")}</td>
                  <td>
                    {quote.price.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 4 })}
                  </td>
                  <td>{money}</td>
                </tr>}
              </tbody>
            </table>
            {ticket.snapshot&&(ticket.snapshot.proof||ticket.snapshot.details?.length||decorations.length)?<div style={{display:"flex",gap:"12px",alignItems:"start",margin:"8px 0"}}>
              <DesignViews snapshot={ticket.snapshot} compact/>
              <div style={{fontSize:"11px"}}><b>{tr("Production details","加工明細","加工明细")}</b> {ticket.snapshot.proofVersion?.slice(0,8)}
              {decorations.map((row,i)=><div key={"decoration-"+i}>
                {row.part!==null&&"#"+row.part+" · "}{row.kind==="text"?tr("Text","文字"):tr("Logo","標誌","标志")} · {row.method==="printed"?tr("Print","印刷"):row.method==="deboss"?tr("Deboss","凹刻"):row.method==="emboss"?tr("Emboss","凸起"):tr("Confirm process","工藝待確認","工艺待确认")}
                {row.depth!=null&&" · "+row.depth+tr(" mm"," 毫米")}
              </div>)}
              {ticket.snapshot.details?.map((line,i)=><div key={i}>{line.group} × {line.qty} · {finishSummary({recipe:{finish_id:line.finish}})} {line.colour}</div>)}</div></div>:null}
            <div className="sheet-total">
              <span>{tr("Total ·", "總額 ·", "总额 ·")} {quote.currency}</span>
              <strong>{money}</strong>
            </div>
            <section>
              <small>{tr("Lead time", "交貨期", "交货期")}</small>
              <b>{quote.days} {tr("days", "天", "天")}</b>
            </section>
            <section>
              <small>{tr("Commercial terms", "商業條款", "商业条款")}</small>
              <div className="sheet-terms">{quote.terms}</div>
            </section>
            <div className="sheet-foot">
              <b>{language==="en" ? "WIN-CYC GROUP LIMITED" : "WIN-CYC"}</b>
              <span>
                {code} / {issued ? tr("Quote record", "正式報價", "正式报价") : tr("For internal review only", "僅供內部審閱", "仅供内部审阅")}
              </span>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
