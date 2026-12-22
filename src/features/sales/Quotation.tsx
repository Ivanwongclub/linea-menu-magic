import { useEffect, useRef } from "react";
import { Dialog, DialogTrigger, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import type { Ticket, Quote } from "./Sales";
import sheetStyle from "./quotation.css?inline";

const hkDate = (s: string) =>
  new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "Asia/Hong_Kong" }).format(new Date(s));

export function Quotation({ ticket, quote, issued }: { ticket: Ticket; quote: Quote; issued?: string }) {
  const printFrame = useRef<HTMLIFrameElement | null>(null);
  useEffect(() => () => printFrame.current?.remove(), []);
  const sheet = useRef<HTMLDivElement>(null);
  const code = ticket.ref + "-Q" + String(quote.number).padStart(2, "0");
  const item = ticket.name || ticket.product || "Custom request";
  const contact = ticket.contact;
  const money = quote.total.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  function print() {
    // Copy only the rendered sheet. Never print the portal, private notes or guest URL.
    printFrame.current?.remove();
    const frame = document.createElement("iframe");
    printFrame.current = frame;
    frame.title = "Print quotation";
    frame.style.cssText = "position:fixed;left:-10000px;top:0;width:210mm;height:297mm;border:0";
    document.body.appendChild(frame);
    const doc = frame.contentDocument!,
      win = frame.contentWindow!;
    doc.title = (issued ? "" : "DRAFT-") + code;
    const style = doc.createElement("style");
    style.textContent = "@page {size:A4;margin:20mm 17mm} body {margin:0}" + sheetStyle;
    doc.head.append(style);
    doc.body.append(sheet.current!.cloneNode(true));
    win.addEventListener("afterprint", () => setTimeout(() => frame.remove(), 0), { once: true });
    setTimeout(() => frame.remove(), 120000);
    const trigger = document.activeElement;
    win.print();
    if (trigger instanceof HTMLElement) trigger.focus();
  }
  return (
    <Dialog>
      <DialogTrigger asChild>
        <button type="button" className="font-semibold underline underline-offset-4 text-teal-900">
          {issued ? "Preview PDF" : "Preview draft"}
        </button>
      </DialogTrigger>
      <DialogContent className="max-w-[min(920px,98vw)] max-h-[95vh] flex flex-col gap-3 bg-stone-100 p-4">
        <div className="flex flex-wrap items-center justify-between pr-8 gap-2">
          <div>
            <DialogTitle>{code}</DialogTitle>
            <DialogDescription>Use A4 and turn off browser headers and footers.</DialogDescription>
          </div>
          <Button type="button" onClick={print}>
            Print / Save PDF
          </Button>
        </div>
        <div className="overflow-auto">
          <style>{sheetStyle}</style>
          <div ref={sheet} className="winc-sheet">
            <div className="sheet-head">
              <div>
                <b>WIN-CYC</b>
                <div>GROUP LIMITED</div>
              </div>
              <div>
                <strong>{issued ? "Quotation" : "Internal draft"}</strong>
                <div>{code}</div>
              </div>
            </div>
            <div className="sheet-parties">
              <div>
                <small>Prepared for</small>
                <h2>{contact.company || contact.name}</h2>
                {contact.company && <div>{contact.name}</div>}
                <div>{contact.email}</div>
              </div>
              <div>
                <small>{issued ? "Issued" : "Status"}</small>
                <b>{issued ? hkDate(issued) : "Not issued"}</b>
                <small>Valid through · Hong Kong</small>
                <b>{hkDate(quote.until)}</b>
              </div>
            </div>
            <table>
              <thead>
                <tr>
                  <th>Product / Design</th>
                  <th>Qty (pcs)</th>
                  <th>Unit ({quote.currency})</th>
                  <th>Amount</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>
                    <b>{item}</b>
                    {ticket.name && ticket.product && <div>{ticket.product}</div>}
                    <div>Enquiry {ticket.ref}</div>
                  </td>
                  <td>{quote.quantity.toLocaleString("en-GB")}</td>
                  <td>
                    {quote.price.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 4 })}
                  </td>
                  <td>{money}</td>
                </tr>
              </tbody>
            </table>
            <div className="sheet-total">
              <span>Total · {quote.currency}</span>
              <strong>{money}</strong>
            </div>
            <section>
              <small>Lead time</small>
              <b>{quote.days} days</b>
            </section>
            <section>
              <small>Commercial terms</small>
              <div className="sheet-terms">{quote.terms}</div>
            </section>
            <div className="sheet-foot">
              <b>WIN-CYC GROUP LIMITED</b>
              <span>
                {code} / {issued ? "Quote record" : "For internal review only"}
              </span>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
