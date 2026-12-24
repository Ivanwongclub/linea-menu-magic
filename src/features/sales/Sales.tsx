import {Specification,DesignViews} from "./Specification";
import {finishSummary} from "./finishSummary";
import {useI18n} from "@/features/i18n/I18nProvider";
import { useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/features/auth/AuthProvider";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { Button } from "@/components/ui/button";
import { RefreshCw, ArrowRight } from "lucide-react";
import { Quotation, QuoteAccess } from "./Quotation";
import "./sales.css";

type RequestItem = {code:string;quantity:number;moq:number};
export type Quote = {
  lines?: (RequestItem & {requested:number;price:number;amount:number})[];
  number: number;
  currency: string;
  quantity: number;
  price: number;
  days: number;
  until: string;
  terms: string;
  total: number;
};
type Entry = {
  kind: string;
  id: number;
  by: string;
  at: string;
  delivery?: string;
  data: Partial<Quote> & { designVersion?:string;quoteNumber?:number;batch?: {code:string;quantity:number;sent:number;remaining:number}[]; text?: string; eta?:string; tracking?:string };
};
const englishQueues = {
  all: "All enquiries",
  orders: "Orders",
  delivery: "Delivery ≤ 3 days",
  late: "Overdue",
  today: "Due today",
  soon: "Expiring ≤ 3 days",
  expired: "Expired quotes",
  free: "Unassigned",
};
type Queue = keyof typeof englishQueues;
export type Ticket = {
  design?:string;
  due?: string;
  expiry?: string;
  tags?: Queue[];
  orderNo?:string; orderStage?:string; eta?:string; tracking?:string;
  id: string;
  ref: string;
  state: string;
  version: number;
  subject: string;
  name?: string;
  items?: RequestItem[];
  quantity?: number;
  product?: string;
  message: string;
  assigned?: string;
  updated: string;
  guest: boolean;
  contact: { name: string; email: string; phone: string; company: string };
  snapshot?: { angles?:{back:string;side:string};code?:string;proofVersion?:string;signoff?:{at:string;design:string;quote:number;terms:Quote};proof?:string;details?:{group:string;finish:string;colour:string|null;qty:number}[];production?: {revision:number;linked:number;fixed:number;parts?:number}; recipe: { part_finishes?:Record<string,string>;hidden_groups?:number[];finish_id?: string; size_variant_id?: string; layers?: unknown[] } };
  draft?: Quote;
  events: Entry[];
};
type Inbox = {
  counts?: Partial<Record<Queue, number>>;
  items: Ticket[];
  staff?: { id: string; label: string }[];
  approve: boolean;
};
const englishLabels: Record<string, string> = {
  schedule: "Reminder set",
  complete: "Follow-up completed",
  new: "New",
  open: "In progress",
  draft: "Draft",
  approved: "Approved",
  sent: "Quote issued",
  revision: "Revision requested",
  accepted: "Accepted",
  declined: "Declined",
  closed: "Closed",
  quote: "RFQ",
  sample: "Sample",
  custom: "Custom",
  other: "General",
  partnership: "Partnership",
  note: "Private note",
  reply: "Reply",
  message: "Message",
  assign: "Assigned",
  approve: "Approved",
  accept: "Accepted",
  decline: "Declined",
  revise: "Revision requested",
  close: "Closed",
  submitted: "Received",
};
const date = (s: string, lang: string) => new Date(s).toLocaleString(lang==="en"?"en-GB":lang, { dateStyle: "medium", timeStyle: "short" });
const today = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Hong_Kong" }).format(new Date());
async function inbox(p: Record<string, Json>) {
  const { data, error } = await supabase.rpc(p.staff && !p.id ? "sales_queue" : "sales_inbox", { p });
  if (error) throw error;
  return data as unknown as Inbox;
}
export default function Sales({ staff = false }: { staff?: boolean }) {
  const {language}=useI18n();
  const tr=(en:string,tw:string,cn=tw)=>language==="en"?en:language==="zh-Hans"?cn:tw;
  const { session, loading } = useAuth();
  const { hash } = useLocation();
  const key = !staff && hash ? hash.slice(1) : "";
  if (loading) return null;
  if (!session && !key)
    return (
      <div className="p-16 text-center">
        <Link className="underline" to="/designer-studio/login?next=/designer-studio/enquiries">
          {tr("Sign in to view your enquiries", "登入查看查詢", "登入查看查询")}
        </Link>{" "}
        {tr("or use your private receipt link.", "或使用私人查詢連結。", "或使用私人查询连结。")}
      </div>
    );
  return (
    <Workspace
      key={String(staff) + key + session?.user.id}
      staff={staff}
      token={key}
      uid={session?.user.id || ""}
    />
  );
}
function Workspace({ staff, token, uid }: { staff: boolean; token: string; uid: string }) {
  const {language}=useI18n();
  const tr=(en:string,tw:string,cn=tw)=>language==="en"?en:language==="zh-Hans"?cn:tw;
  const queues=language==="en"?englishQueues:{all:tr("","全部查詢","全部查询"),orders:tr("","訂單管理","订单管理"),delivery:tr("","三日內交貨及逾期","三日内交货及逾期"),late:"已逾期",today:"今日到期",soon:tr("","三日內到期","三日内到期"),expired:tr("","報價已過期","报价已过期"),free:"未分配"};
  const labels:Record<string,string>=language==="en"?englishLabels:{
    schedule:tr("","已設定提醒","已设置提醒"),complete:tr("","完成跟進","完成跟进"),new:"新增",open:tr("","跟進中","跟进中"),draft:"草稿",approved:tr("","已批准","已批准"),sent:tr("","已報價","已报价"),revision:"要求修改",accepted:"已接受",declined:tr("","已拒絕","已拒绝"),closed:"已完成",quote:tr("","詢價","询价"),sample:tr("","樣辦","样品"),custom:tr("","訂製","定制"),other:"一般",partnership:"合作",note:tr("","內部備註","内部备注"),reply:tr("","回覆","回复"),message:"留言",assign:"已分配",approve:"已批准",accept:"已接受",decline:tr("","已拒絕","已拒绝"),revise:"要求修改",close:"已完成",submitted:"已收到"};
  const [params] = useSearchParams();
  const [search, setSearch] = useState(params.get("ref") || "");
  const [status, setStatus] = useState("");
  const [editing, setEditing] = useState(false);
  const [queue, setQueue] = useState<Queue>("all");
  const [mine, setMine] = useState(false);
  const [offset, setOffset] = useState(0);
  const [selected, select] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const scope = { staff, key: token };
  const filter = { ...scope, search, status, queue, mine: mine ? "yes" : "", offset };
  const config = { retry: false, gcTime: 0, refetchOnWindowFocus: true };
  const list = useQuery({
    ...config,
    refetchInterval: staff && !editing && !busy ? 60000 : false,
    queryKey: ["tickets", uid, filter],
    queryFn: () => inbox(filter),
  });
  const rows = list.data?.items.slice(0, 30) || [];
  const id = rows.find((x) => x.id === selected)?.id || rows[0]?.id;
  const detail = useQuery({
    ...config,
    queryKey: ["ticket", uid, scope, id],
    enabled: !!id,
    queryFn: () => inbox({ ...scope, id }),
  });
  const r = detail.isError || list.isError ? undefined : detail.data?.items[0];
  const [checkedDesign,checkDesign]=useState("");
  const issued = r?.events.filter((ev) => ev.kind === "sent").at(-1);
  const confirmationKey=r?.id+"-"+r?.version;
  const stages = ["ordered","production","shipped","fulfilled"];
  const stage = r?.events.filter(ev=>stages.includes(ev.kind)||ev.kind==="partial").at(-1);
  const nextStep = stage?.kind==="partial" ? "shipped" : stages[stage ? stages.indexOf(stage.kind)+1 : 0];
  const orderLabels: Record<string,string> = {
    partial:tr("Partially shipped","部分出貨","部分发货"),
    ordered:tr("Order created","已建立訂單","已建立订单"),
    production:tr("In production","生產中","生产中"),
    shipped:tr("Shipped","已出貨","已发货"),
    fulfilled:tr("Completed","已完成","已完成"),
  };
  const stepLabels: Record<string,string> = {
    ordered:tr("Create order","建立訂單","建立订单"),
    production:tr("Start production","開始生產","开始生产"),
    shipped:tr("Mark shipped","確認出貨","确认发货"),
    fulfilled:tr("Complete order","完成訂單","完成订单"),
  };
  const shipments=issued?.data.lines ?? [{code:r?.product||r?.ref,quantity:issued?.data.quantity||0}];
  const active = rows.find((t) => t.id === id);
  function reset() {
    setEditing(false);
    setOffset(0);
    select("");
    setFailure("");
  }
  async function refresh() {
    await Promise.all([list.refetch(), ...(id ? [detail.refetch()] : [])]);
  }
  async function act(action: string, fields: Record<string, string|number[]> = {}) {
    if (!r || busy) return;
    setBusy(true);
    setFailure("");
    try {
      const { error } = await supabase.rpc(
        action === "schedule" || action === "complete" ? "sales_followup" : "sales_action",
        {
          p: { ...scope, id: r.id, version: r.version, action, ...fields },
        },
      );
      if (error) {
        setFailure(
          error.message.includes("Case changed")
            ? tr("This enquiry has changed. Refresh and review before retrying.", "查詢已更新，請重新整理後再試。", "查询已更新，请重新整理后再试。")
            : tr("Update failed. Check permissions, terms and expiry, then refresh.", "更新失敗，請檢查權限、條款及有效期。", "更新失败，请检查权限、条款及有效期。"),
        );
        return;
      }
      setEditing(false);
      select(r.id);
      await refresh();
    } catch {
      setFailure(tr("Connection interrupted. Refresh and check the history before repeating this action.", "連線中斷，請重新整理並查看紀錄後再試。", "连线中断，请重新整理并查看纪录后再试。"));
    } finally {
      setBusy(false);
    }
  }
  return (
    <QuoteAccess.Provider value={async () => {
      const fresh = (await inbox({ ...scope, id })).items[0];
      return !!fresh && fresh.id === r?.id && fresh.version === r.version;
    }}>
    <div className="sales mx-auto max-w-7xl py-6 px-4 text-sm">
      <header className="flex gap-4 justify-between items-center flex-wrap mb-6">
        <div>
          <small>{staff ? tr("SALES DESK","業務管理","业务管理") : tr("DESIGNER STUDIO","設計工作室","设计工作室")}</small>
          <h1 className="text-3xl font-semibold mt-1">
            {staff ? tr("Enquiries & quotes","查詢及報價","查询及报价") : token ? tr("Private enquiry","私人查詢","私人查询") : tr("My enquiries","我的查詢","我的查询")}
          </h1>
        </div>
        <div className="flex gap-2">
          {!staff && (
            <Button asChild variant="outline">
              <Link to="/contact">{tr("New enquiry", "新增查詢", "新增查询")}</Link>
            </Button>
          )}
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => {
              setFailure("");
              void refresh();
            }}
          >
            <RefreshCw size={14} className="mr-2" /> {tr("Refresh","重新整理","刷新")}
          </Button>
        </div>
      </header>
      {staff && list.data && (
        <nav aria-label={tr("Follow-up queues", "跟進清單", "跟进清单")} className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2 mb-5">
          {(Object.keys(queues) as Queue[]).map((k) => (
            <button
              type="button"
              key={k}
              aria-pressed={queue === k}
              disabled={busy}
              onClick={() => {
                reset();
                setQueue(k);
              }}
              className="text-left rounded border p-3 hover:bg-stone-50 aria-pressed:bg-teal-950 aria-pressed:text-white"
            >
              <span className="block text-xs">{queues[k]}</span>
              <strong
                className={
                  "text-2xl " +
                  (queue !== k && ["late", "expired"].includes(k) && list.data.counts?.[k]
                    ? "text-orange-800"
                    : "")
                }
              >
                {list.data.counts?.[k] || 0}
              </strong>
            </button>
          ))}
        </nav>
      )}
      {list.error || detail.error ? (
        <p role="alert">
          {staff
            ? tr("Unable to open inbox. Check your sales access and connection.", "無法開啟查詢，請檢查業務權限及網絡。", "无法开启查询，请检查业务权限及网络。")
            : tr("Unable to load enquiries. Check your link and connection.", "無法載入查詢，請檢查連結及網絡。", "无法载入查询，请检查连结及网络。")}
        </p>
      ) : (
        <div className={token ? "max-w-3xl mx-auto" : "grid gap-6 lg:grid-cols-[310px_1fr]"}>
          {!token && (
            <aside className="space-y-3 max-h-[60vh] overflow-auto">
              <input
                type="search"
                aria-label={tr("Search", "搜尋", "搜寻")}
                placeholder={tr("Search reference, name or product","搜尋編號、名稱或產品","搜索编号、名称或产品")}
                value={search}
                onChange={(e) => {
                  reset();
                  setSearch(e.target.value);
                }}
              />
              <div className="flex gap-3 items-center">
                <select
                  aria-label={tr("Status", "狀態", "状态")}
                  value={status}
                  onChange={(e) => {
                    reset();
                    setStatus(e.target.value);
                  }}
                >
                  <option value="">{tr("All statuses","所有狀態","所有状态")}</option>
                  {[
                    "new",
                    "open",
                    ...(staff ? ["draft", "approved"] : []),
                    "sent",
                    "revision",
                    "accepted",
                    "declined",
                    "closed",
                  ].map((k) => (
                    <option key={k} value={k}>
                      {labels[k]}
                    </option>
                  ))}
                </select>
                {staff && (
                  <label className="flex gap-2 shrink-0 items-center">
                    <input
                      type="checkbox"
                      checked={mine}
                      onChange={() => {
                        reset();
                        setMine(!mine);
                      }}
                    />
                    {tr("Mine","由我跟進","由我跟进")}
                  </label>
                )}
              </div>
              {staff && <div className="text-xs text-stone-500">{tr("Earliest follow-up first · Hong Kong time","按跟進日期排序 · 香港時間","按跟进日期排序 · 香港时间")}</div>}
              <div className="border divide-y max-h-96 lg:max-h-[65vh] overflow-auto">
                {rows.map((t) => (
                  <button
                    className="block w-full text-left p-4 hover:bg-stone-50"
                    aria-current={t.id === id}
                    disabled={busy}
                    key={t.id}
                    onClick={() => {
                      setEditing(false);
                      select(t.id);
                      setFailure("");
                    }}
                  >
                    <div className="flex justify-between gap-1">
                      <small>
                        {t.orderNo || t.ref} · {labels[t.subject]}
                      </small>
                      <span className="text-xs">{t.orderStage ? orderLabels[t.orderStage] : labels[t.state]}</span>
                    </div>
                    {t.orderNo && <div className="text-xs break-all">{[t.ref,t.eta,t.tracking].filter(Boolean).join(" · ")}</div>}
                    <div className="font-medium truncate my-1">
                      {staff ? t.contact.company || t.contact.name : t.name || t.product || labels[t.subject]}
                    </div>
                    {staff ? (
                      <>
                        <div className="text-xs text-stone-500 truncate">
                          {t.product || t.contact.name} ·{" "}
                          {detail.data?.staff?.find((u) => u.id === t.assigned)?.label || tr("Unassigned","未分配","未分配")}
                        </div>
                        <div className="flex flex-wrap gap-2 text-xs mt-2">
                          {t.due && (
                            <span
                              className={
                                t.tags?.includes("late") ? "text-orange-800 font-medium" : "text-teal-800"
                              }
                            >
                              {t.tags?.includes("late") ? tr("Overdue", "已逾期", "已逾期") : tr("Follow up", "跟進", "跟进")} · {t.due}
                            </span>
                          )}
                          {t.tags?.includes("expired") && <span className="text-red-800">{tr("Quote expired","報價已過期","报价已过期")}</span>}
                        </div>
                      </>
                    ) : (
                      <div className="text-xs text-stone-500">{date(t.updated,language)}</div>
                    )}
                  </button>
                ))}
              </div>
              <div className="flex justify-between">
                {offset > 0 && <button onClick={() => setOffset(offset - 30)}>{tr("Previous", "上一頁", "上一页")}</button>}
                {list.data?.items.length === 31 && <button onClick={() => setOffset(offset + 30)}>{tr("Next", "下一頁", "下一页")}</button>}
              </div>
            </aside>
          )}
          <section className="min-w-0">
            {staff && active && r && active.version !== r.version && !busy && (
              <p role="status" className="p-3 bg-amber-50">
                {tr("Updated by another user. Refresh before continuing.", "其他人已更新此查詢，請重新整理。", "其他人已更新此查询，请重新整理。")}
              </p>
            )}
            {failure && (
              <p className="p-3 mb-3 bg-amber-50 text-red-800 sticky top-20 z-10" role="alert">
                {failure}
              </p>
            )}
            {r && detail.data ? (
              <fieldset
                  style={staff?{maxHeight:"60vh",overflowY:"auto"}:undefined}
                onChange={() => setEditing(true)}
                disabled={busy}
                key={r.id + ":" + r.version}
                className="space-y-4 min-w-0"
              >
                <div className="border p-5 space-y-3">
                  <div className="flex justify-between flex-wrap gap-2">
                    <small>
                      {r.ref} / {labels[r.subject]}
                    </small>
                    <strong data-testid="state" className="bg-teal-50 text-teal-900 px-3 py-1 rounded-full">
                      {labels[r.state]}
                    </strong>
                  </div>
                  <h2 className="font-semibold text-xl">
                    {r.name || r.product || labels[r.subject]}{" "}
                    {r.quantity && " · " + r.quantity.toLocaleString() + tr(" pcs"," 件"," 件")}
                  </h2>
                  <div>
                    {[r.contact.name, r.contact.company, r.contact.email, r.contact.phone]
                      .filter(Boolean)
                      .join(" · ")}
                  </div>
                  <p className="whitespace-pre-wrap">{r.message}</p>
                  {issued && ["sent","accepted","revision"].includes(r.state) && (
                    <div className="flex items-center gap-3 flex-wrap rounded bg-teal-50 p-3">
                      <span className="font-medium">{tr("Quote","報價","报价")} #{issued.data.number} · {labels[r.state]}</span>
                      <b>
                        {issued.data.currency}{" "}
                        {issued.data.total?.toLocaleString("en-GB", { minimumFractionDigits: 2 })}
                      </b>
                      <span className="mr-auto">
                        {r.state!=="sent" ? tr("Original validity","原有效期","原有效期") : String(issued.data.until) < today() ? tr("Expired", "已逾期", "已逾期") : tr("Valid through","有效期至","有效期至")} · {issued.data.until}{" "}
                        {tr("(HK)", "（香港時間）", "（香港时间）")}
                      </span>
                      <Quotation ticket={r} quote={issued.data as Quote} issued={issued.at} />
                    </div>
                  )}
                  {(stage || (staff && r.state==="accepted")) && (
                    <section className="flex flex-wrap items-center gap-3 border p-3">
                      <strong className="mr-auto">{stage ? stage.data.text+" · "+orderLabels[stage.kind] : tr("Ready to order","待建立訂單","待建立订单")}</strong>
                      {stage?.data.eta && stage.data.eta<today() && nextStep && nextStep!=="fulfilled" && <strong className="text-red-700">{tr("Delivery overdue","交貨逾期","交货逾期")}</strong>}
                      {stage?.data.eta && <span>{tr("Estimated delivery","預計交貨","预计交货")} · {stage.data.eta}</span>}
                      {stage?.data.tracking && <span className="break-all">{tr("Tracking number","運單號碼","运单号码")} · {stage.data.tracking}</span>}
                      {staff && r.assigned===uid && r.state==="accepted" && nextStep &&
                        <form key={r.id+nextStep+stage?.id} className="flex flex-wrap items-end gap-2" onSubmit={e=>{
                          e.preventDefault();
                          const fields=new FormData(e.currentTarget);
                          if(confirm(stepLabels[nextStep]+" · "+r.ref+" · "+issued?.data.currency+" "+issued?.data.total+"?"))
                            void act(nextStep,{...(nextStep==="shipped"?{quantities:fields.getAll("quantity").map(Number)}:{}),eta:String(fields.get("eta")||""),tracking:String(fields.get("tracking")||"")});
                        }}>
                          {nextStep!=="fulfilled" && <label>{tr("Estimated delivery","預計交貨","预计交货")}
                            <input className="block border p-2" type="date" min={today()} name="eta"/></label>}
                          {nextStep==="shipped" && <fieldset className="basis-full max-h-44 overflow-auto">
                            <legend>{tr("Qty in this shipment / remaining","本批出貨量／餘量","本批发货量／余量")}</legend>
                            {shipments.map((line,i)=>{
                              const left=stage?.data.batch?.[i]?.remaining??line.quantity;
                              return <label key={i} className="flex items-center gap-3 p-1">{line.code}
                                <input className="border w-24 p-1" type="number" name="quantity" required min={0} max={left} defaultValue={left}/> / {left}</label>
                            })}
                          </fieldset>}
                          {nextStep==="shipped" && <label>{tr("Tracking number","運單號碼","运单号码")}
                            <input className="block border p-2" name="tracking" maxLength={100}/></label>}
                          <Button disabled={busy} type="submit">{stepLabels[nextStep]}</Button>
                        </form>}
                    </section>
                  )}
                  {r.snapshot&&<><Specification ticket={r} staff={staff}/><DesignViews snapshot={r.snapshot} compact/></>}
                  {r.snapshot?.production && <p>{tr("Production revision","生產版本","生产版本")} {r.snapshot.production.revision} · {tr("Linked","聯動","联动")} {r.snapshot.production.linked} · {tr("Fixed","固定")} {r.snapshot.production.fixed}</p>}
                  {r.snapshot && (
                    <details className="bg-stone-50 p-3">
                      <summary className="cursor-pointer">
                        {tr("Design at submission ·", "提交時的設計 ·", "提交时的设计 ·")} {r.product} {finishSummary(r.snapshot)} ·{" "}
                        {Array.isArray(r.snapshot.recipe?.layers) ? r.snapshot.recipe.layers.length : 0}{" "}
                        {language === "en" ? (r.snapshot.recipe?.layers?.length === 1 ? "layer" : "layers") : tr("","個圖層","个图层")}
                      </summary>
                      <pre className="text-xs overflow-auto max-h-60">
                        {language==="en" ? JSON.stringify(r.snapshot.recipe, null, 2) : r.name || tr("","已儲存設計","已保存设计")}
                      </pre>
                    </details>
                  )}
                  {staff && r.guest && (
                    <p className="text-stone-600 text-xs">
                      {tr("Guest · replies appear on their private link. Email address unverified. Follow up directly if needed.", "訪客可透過私人連結查看回覆。電郵地址尚未核實，必要時請直接跟進。", "访客可透过私人连结查看回复。电邮地址尚未核实，必要时请直接跟进。")}
                    </p>
                  )}
                  {staff && r.state !== "closed" && (
                    <form
                      className="flex gap-2"
                      onSubmit={(e) => {
                        e.preventDefault();
                        void act("assign", { owner: String(new FormData(e.currentTarget).get("owner")) });
                      }}
                    >
                      <select name="owner" aria-label={tr("Owner", "負責人", "负责人")} defaultValue={r.assigned || uid}>
                        {detail.data.staff?.map((u) => (
                          <option value={u.id} key={u.id}>
                            {u.label}
                          </option>
                        ))}
                      </select>
                      <Button variant="outline">{r.assigned ? tr("Reassign","重新分配","重新分配") : tr("Assign","分配","分配")}</Button>
                    </form>
                  )}
                </div>
                {staff && active && !["closed", "accepted", "declined"].includes(r.state) && (
                  <div className="bg-stone-50 p-4 border rounded space-y-2">
                    <div className="flex justify-between flex-wrap gap-2">
                      <b className={active.tags?.includes("late") ? "text-orange-800" : "text-teal-900"}>
                        {active.due
                          ? (active.tags?.includes("late") ? tr("Overdue since ", "逾期日期 ", "逾期日期 ") : tr("Follow up · ", "跟進日期 · ", "跟进日期 · ")) + active.due
                          : tr("No follow-up scheduled","未安排跟進","未安排跟进")}
                      </b>
                      {active.expiry && (
                        <span>
                          {active.tags?.includes("expired") ? tr("Quote expired","報價已過期","报价已过期") : tr("Quote valid through","報價有效期至","报价有效期至")} ·{" "}
                          {active.expiry}
                        </span>
                      )}
                    </div>
                    {r.assigned === uid ? (
                      <form
                        className="flex flex-wrap gap-2 items-center"
                        onSubmit={(e) => {
                          e.preventDefault();
                          void act("schedule", { date: String(new FormData(e.currentTarget).get("due")) });
                        }}
                      >
                        <label className="max-w-48">
                          <input
                            aria-label={tr("Follow-up date", "跟進日期", "跟进日期")}
                            type="date"
                            name="due"
                            min={today()}
                            required
                            defaultValue={active.due && active.due > today() ? active.due : today()}
                          />
                        </label>
                        <Button variant="outline">{tr("Set reminder", "設定提醒", "设定提醒")}</Button>
                        {active.due && (
                          <Button variant="ghost" type="button" onClick={() => void act("complete")}>
                            {tr("Mark done","完成跟進","完成跟进")}
                          </Button>
                        )}
                      </form>
                    ) : (
                      <p className="text-xs">{tr("Assign this case to yourself to manage reminders.", "請先將此查詢分配給自己，再設定提醒。", "请先将此查询分配给自己，再设定提醒。")}</p>
                    )}
                    <p className="text-xs text-stone-600">
                      {tr("Internal only · changing this date does not extend a quote.", "僅供內部使用，修改日期不會延長報價有效期。", "仅供内部使用，修改日期不会延长报价有效期。")}
                    </p>
                  </div>
                )}
                {staff && r.subject === "quote" && r.assigned && (
                  <QuoteTools ticket={r} owner={uid === r.assigned} approve={detail.data.approve} act={act} />
                )}
                {r.state !== "closed" && (
                  <form
                    className="space-y-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const action = (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value");
                      if (action) void act(action, { text: String(new FormData(e.currentTarget).get("text")) });
                    }}
                  >
                    <textarea
                      name="text"
                      maxLength={4000}
                      rows={2}
                      required
                      placeholder={staff && r.assigned !== uid ? tr("Internal note","內部備註","内部备注") : tr("Write a message…","輸入訊息…","输入消息…")}
                    />
                    <div className="flex flex-wrap gap-2">
                      {staff ? (
                        <>
                          <Button variant="outline" value="note">
                            {tr("Private note","內部備註","内部备注")}
                          </Button>
                          {r.assigned === uid && <Button value="reply">{tr("Reply to customer","回覆客戶","回复客户")}</Button>}
                        </>
                      ) : (
                        <>
                          <Button value="message">{tr("Send message","傳送訊息","发送消息")}</Button>
                          {r.state === "sent" && (
                            <Button variant="outline" value="revise">
                              {tr("Request revision","要求修改","要求修改")}
                            </Button>
                          )}
                        </>
                      )}
                    </div>
                  </form>
                )}
                <div className="divide-y border">
                  {[...r.events].reverse().map((ev) => (
                    <article key={ev.id} className="p-4">
                      <div className="flex gap-2 justify-between text-xs text-stone-500 mb-1">
                        <span>
                          <b className="text-stone-800">{orderLabels[ev.kind] ?? labels[ev.kind]}</b> · {ev.by==="You" ? tr("You","本人") : ev.by==="Customer" ? tr("Customer","客戶","客户") : ev.by==="WINC" ? tr("WINC","業務團隊","业务团队") : ev.by}
                        </span>
                        <span>
                          {date(ev.at,language)} {ev.delivery && tr(" · Email "," · 電郵"," · 邮件") + (language==="en" ? ev.delivery : ev.delivery==="sent" ? tr("","已傳送","已发送") : ev.delivery==="failed" ? tr("","傳送失敗","发送失败") : tr("","待傳送","待发送"))}
                        </span>
                      </div>
                      {ev.data.batch && <div className="max-h-36 overflow-auto">
                        <strong>{ev.data.tracking}</strong>
                        {ev.data.batch.map((line,i)=><p key={i}>{line.code} · {tr("Shipped","本批","本批")} {line.quantity} · {tr("Remaining","餘下","剩余")} {line.remaining}</p>)}
                      </div>}
                      {ev.data.text && <p className="whitespace-pre-wrap">{ev.data.text}</p>}
                      {ev.kind === "sent" && (
                        <>
                          <div className="text-xs font-semibold text-teal-800">
                            {ev.id===issued?.id ? tr("Latest issued quote","最新發出的報價","最新发出的报价") : tr("Previous version · reference only","舊版本 · 僅供參考","旧版本 · 仅供参考")}
                          </div>
                          <QuoteCard ticket={r} quote={ev.data as Quote} issued={ev.at} />
                          {!staff && r.state === "sent" && ev.id === issued?.id && (
                            <div className="flex gap-2 flex-wrap">
                              {r.snapshot&&<label className="basis-full flex gap-2 items-center text-sm"><input type="checkbox" checked={checkedDesign===confirmationKey} onChange={e=>checkDesign(e.target.checked?confirmationKey:"")}/>{tr("I confirm this design and its production details. Acceptance locks this version.","我確認此設計及加工明細，接受報價後鎖定此版本。","我确认此设计及加工明细，接受报价后锁定此版本。")} · {(r.snapshot.proofVersion??r.id).slice(0,8)}</label>}
                              {String(ev.data.until) >= today() ? (
                                <Button disabled={!!r.snapshot&&checkedDesign!==confirmationKey}
                                  onClick={() =>
                                    confirm([tr("Accept this quotation and its terms?", "接受此報價及條款？", "接受此报价及条款？"),
                                      "#"+ev.data.number+" · "+ev.data.currency+" "+Number(ev.data.total).toFixed(2),
                                      tr("Valid through","有效期至","有效期至")+" "+ev.data.until].join("\n")) && void act("accept",r.snapshot?{confirmedDesign:r.snapshot.proofVersion??r.id,confirmedQuote:String(ev.data.number)}:{})
                                  }
                                >
                                  {tr("Accept quote","接受報價","接受报价")}
                                </Button>
                              ) : (
                                <span>{tr("Expired · request a revision", "已逾期，請要求修改報價。", "已逾期，请要求修改报价。")}</span>
                              )}
                              <Button
                                variant="outline"
                                onClick={() => confirm(tr("Decline this quotation?", "拒絕此報價？", "拒绝此报价？")) && void act("decline")}
                              >
                                {tr("Decline","拒絕","拒绝")}
                              </Button>
                            </div>
                          )}
                        </>
                      )}
                    </article>
                  ))}
                </div>
                {staff &&
                  r.assigned === uid &&
                  ["open", "accepted", "declined", "revision", "draft"].includes(r.state) && (!stage || !nextStep) && (
                    <Button
                      variant="outline"
                      onClick={() =>
                        confirm(tr("Close this enquiry? Further replies will be disabled.", "結束查詢後將不能回覆，是否繼續？", "结束查询后将不能回复，是否继续？")) && void act("close")
                      }
                    >
                      {tr("Close enquiry","結束查詢","结束查询")}
                    </Button>
                  )}
              </fieldset>
            ) : (
              <p>{list.isFetching || detail.isFetching ? tr("Loading…","載入中…","加载中…") : tr("No enquiries found.","沒有查詢","没有查询")}</p>
            )}
          </section>
        </div>
      )}
    </div>
    </QuoteAccess.Provider>
  );
}

function QuoteCard({ ticket: r, quote: q, issued }: { ticket: Ticket; quote: Quote; issued?: string }) {
  const {language}=useI18n();
  const tr=(en:string,tw:string,cn=tw)=>language==="en"?en:language==="zh-Hans"?cn:tw;
  return (
    <div className="bg-stone-50 my-3 p-4 space-y-2">
      <small>
        WIN-CYC / {r.ref} / {!issued ? tr("INTERNAL DRAFT", "內部草稿", "内部草稿") : tr("QUOTATION", "報價單", "报价单")} {q.number}
      </small>
      <div>
        {r.contact.company || r.contact.name} · {r.name || r.product || tr("Custom request", "訂製要求", "订制要求")}
      </div>
      <div className="text-xl font-semibold">
        {q.currency} {q.total.toFixed(2)}
      </div>
      {q.lines?.map(line=><div key={line.code} className="border-b py-1">
        <b>{line.code}</b> · {tr("Minimum","最低訂購量","最低订购量")} {line.moq} · {line.quantity} × {line.price} = {line.amount.toFixed(2)}
      </div>)}
      <div>
        {q.lines ? null : <>{q.quantity} {tr("pcs ×", "件 ×", "件 ×")} {q.price}</>} {tr("· Lead time", "· 交貨期", "· 交货期")} {q.days} {tr("days · Valid through", "天 · 有效期至", "天 · 有效期至")} {q.until} {tr("(HK)", "（香港時間）", "（香港时间）")}
      </div>
      <p className="whitespace-pre-wrap">{q.terms}</p>
      <Quotation ticket={r} quote={q} issued={issued} />
    </div>
  );
}

function QuoteTools({
  ticket: r,
  owner,
  approve,
  act,
}: {
  ticket: Ticket;
  owner: boolean;
  approve: boolean;
  act: (a: string, f?: Record<string, string>) => Promise<void>;
}) {
  const {language}=useI18n();
  const tr=(en:string,tw:string,cn=tw)=>language==="en"?en:language==="zh-Hans"?cn:tw;
  const q = r.draft;
  const [price, setPrice] = useState(String(q?.price || ""));
  const [lines, setLines] = useState(()=> (r.items || []).map((item,i)=>({
    code:item.code, requested:item.quantity, price:String(q?.lines?.[i]?.price??""),
    moq:String(q?.lines?.[i]?.moq??item.moq)
  })));
  const amounts=lines.map(line=>Math.round(Number(line.price)*10000)*Math.max(line.requested,Number(line.moq)));
  const estimate=amounts.reduce((sum,n)=>sum+Math.round(n/100),0)/100;
  const expired = q && q.until < today();
  const editable =
    owner && (["open", "draft", "approved", "revision"].includes(r.state) || (r.state === "sent" && expired));
  if (!editable && !(r.state === "draft" && approve)) return null;
  return (
    <div className="border p-5 space-y-3">
      <small>{tr("QUOTATION · INTERNAL", "內部報價", "内部报价")}</small>
      {q && ["draft", "approved"].includes(r.state) && <QuoteCard ticket={r} quote={q} />}
      {editable && (
        <details open={!["draft", "approved"].includes(r.state)}>
          <summary className="cursor-pointer font-medium">
            {r.state === "open" ? tr("Prepare quotation", "建立報價", "建立报价") : tr("Edit terms & price", "修改條款及價格", "修改条款及价格")}
          </summary>
          <form
            className="space-y-3 mt-3"
            onSubmit={(e) => {
              e.preventDefault();
              const form = new FormData(e.currentTarget);
              void act("draft", {
                price: lines[0]?.price || price,
                lines: JSON.stringify(lines),
                currency: String(form.get("currency")),
                days: String(form.get("days")),
                until: String(form.get("until")),
                text: String(form.get("terms")),
              });
            }}
          >
            {lines.map((line,i)=><div className="border p-3 grid grid-cols-2 gap-2" key={line.code}>
              <strong className="col-span-2">{line.code} · {tr("Requested","詢價數量","询价数量")} {line.requested}</strong>
              <label>{tr("Unit price","單價","单价")}
                <input name={"price-"+i} type="number" min="0.0001" step="0.0001" max="1000000000" required value={line.price}
                  onChange={e=>setLines(lines.map((l,j)=>i===j?{...l,price:e.target.value}:l))}/>
              </label>
              <label>{tr("Minimum order","最低訂購量","最低订购量")}
                <input name={"moq-"+i} type="number" min="1" max="100000000" required value={line.moq}
                  onChange={e=>setLines(lines.map((l,j)=>i===j?{...l,moq:e.target.value}:l))}/>
              </label>
              <span className="col-span-2">{tr("Quoted quantity","報價數量","报价数量")} {Math.max(line.requested,Number(line.moq))} · {(Math.round(amounts[i]/100)/100).toFixed(2)}</span>
            </div>)}
            <div className="grid gap-3 sm:grid-cols-3">
              <label>
                {tr("Currency","貨幣","货币")}
                <select name="currency" defaultValue={q?.currency || "HKD"}>
                  {["HKD", "USD", "EUR", "CNY"].map((k) => (
                    <option key={k}>{k}</option>
                  ))}
                </select>
              </label>
              {!lines.length && <label>
                {tr("Unit price","單價","单价")}
                <input
                  name="price"
                  required
                  type="number"
                  min="0.0001"
                  step="0.0001"
                  max="1000000000"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                />
              </label>}
              <label>
                {tr("Lead days","交貨天數","交货天数")}
                <input name="days" required min="1" max="3650" type="number" defaultValue={q?.days} />
              </label>
              <label>
                {tr("Valid through","有效期至","有效期至")}
                <input name="until" required type="date" min={today()} defaultValue={q?.until} />
              </label>
            </div>
            <textarea
              required
              name="terms"
              maxLength={4000}
              defaultValue={q?.terms}
              placeholder={tr("Payment, delivery, taxes and conditions","付款、交貨、稅項及條款","付款、交货、税项及条款")}
            />
            <div className="flex gap-4 items-center">
              <Button>{tr("Save draft","儲存草稿","保存草稿")}</Button>{" "}
              {lines.length ? tr("Estimated total ","預計總額 ","预计总额 ")+estimate.toFixed(2) : price && tr("Estimated total ", "預計總額 ", "预计总额 ") + (Number(price) * Number(r.quantity)).toFixed(2)}
            </div>
          </form>
        </details>
      )}
      {expired && <p>{tr("Expired · update the validity date before issuing.", "報價已逾期，請先更新有效日期。", "报价已逾期，请先更新有效日期。")}</p>}
      {!expired &&
        r.state === "draft" &&
        (approve ? <Button onClick={() => void act("approve")}>{tr("Approve quote","批准報價","批准报价")}</Button> : <p>{tr("Awaiting approval","等待批准","等待批准")}</p>)}
      {!expired && r.state === "approved" && owner && (
        <Button onClick={() => confirm(tr("Publish to the customer portal?", "向客戶發出報價？", "向客户发出报价？")) && void act("sent")}>
          {tr("Issue quote","發出報價","发出报价")} <ArrowRight className="ml-2" size={14} />
        </Button>
      )}
    </div>
  );
}
