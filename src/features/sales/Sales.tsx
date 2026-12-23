import {useI18n} from "@/features/i18n/I18nProvider";
import { useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/features/auth/AuthProvider";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { Button } from "@/components/ui/button";
import { RefreshCw, ArrowRight } from "lucide-react";
import { Quotation } from "./Quotation";
import "./sales.css";

export type Quote = {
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
  data: Partial<Quote> & { text?: string };
};
const englishQueues = {
  all: "All enquiries",
  late: "Overdue",
  today: "Due today",
  soon: "Expiring ≤ 3 days",
  expired: "Expired quotes",
  free: "Unassigned",
};
type Queue = keyof typeof englishQueues;
export type Ticket = {
  due?: string;
  expiry?: string;
  tags?: Queue[];
  id: string;
  ref: string;
  state: string;
  version: number;
  subject: string;
  name?: string;
  quantity?: number;
  product?: string;
  message: string;
  assigned?: string;
  updated: string;
  guest: boolean;
  contact: { name: string; email: string; phone: string; company: string };
  snapshot?: { recipe: { finish_id?: string; size_variant_id?: string; layers?: unknown[] } };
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
const date = (s: string) => new Date(s).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });
const today = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Hong_Kong" }).format(new Date());
async function inbox(p: Record<string, Json>) {
  const { data, error } = await supabase.rpc(p.staff && !p.id ? "sales_queue" : "sales_inbox", { p });
  if (error) throw error;
  return data as unknown as Inbox;
}
export default function Sales({ staff = false }: { staff?: boolean }) {
  const { session, loading } = useAuth();
  const { hash } = useLocation();
  const key = !staff && hash ? hash.slice(1) : "";
  if (loading) return null;
  if (!session && !key)
    return (
      <div className="p-16 text-center">
        <Link className="underline" to="/designer-studio/login?next=/designer-studio/enquiries">
          Sign in to view your enquiries
        </Link>{" "}
        or use your private receipt link.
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
  const queues=language==="en"?englishQueues:{all:tr("","全部查詢","全部查询"),late:"已逾期",today:"今日到期",soon:tr("","三日內到期","三日内到期"),expired:tr("","報價已過期","报价已过期"),free:"未分配"};
  const labels:Record<string,string>=language==="en"?englishLabels:{
    schedule:tr("","已設定提醒","已设置提醒"),complete:tr("","完成跟進","完成跟进"),new:"新增",open:tr("","跟進中","跟进中"),draft:"草稿",approved:tr("","已批准","已批准"),sent:tr("","已報價","已报价"),revision:"要求修改",accepted:"已接受",declined:"已拒絕",closed:"已完成",quote:tr("","詢價","询价"),sample:tr("","樣辦","样品"),custom:tr("","訂製","定制"),other:"一般",partnership:"合作",note:tr("","內部備註","内部备注"),reply:"回覆",message:"留言",assign:"已分配",approve:"已批准",accept:"已接受",decline:"已拒絕",revise:"要求修改",close:"已完成",submitted:"已收到"};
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
  const config = { retry: false, gcTime: 0, refetchOnWindowFocus: false };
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
  const r = detail.data?.items[0];
  const issued = r?.events.filter((ev) => ev.kind === "sent").at(-1);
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
  async function act(action: string, fields: Record<string, string> = {}) {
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
            ? "This enquiry has changed. Refresh and review before retrying."
            : "Update failed. Check permissions, terms and expiry, then refresh.",
        );
        return;
      }
      setEditing(false);
      select(r.id);
      await refresh();
    } catch {
      setFailure("Connection interrupted. Refresh and check the history before repeating this action.");
    } finally {
      setBusy(false);
    }
  }
  return (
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
              <Link to="/contact">New enquiry</Link>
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
        <nav aria-label="Follow-up queues" className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 mb-5">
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
            ? "Unable to open inbox. Check your sales access and connection."
            : "Unable to load enquiries. Check your link and connection."}
        </p>
      ) : (
        <div className={token ? "max-w-3xl mx-auto" : "grid gap-6 lg:grid-cols-[310px_1fr]"}>
          {!token && (
            <aside className="space-y-3 max-h-[60vh] overflow-auto">
              <input
                type="search"
                aria-label="Search"
                placeholder={tr("Search reference, name or product","搜尋編號、名稱或產品","搜索编号、名称或产品")}
                value={search}
                onChange={(e) => {
                  reset();
                  setSearch(e.target.value);
                }}
              />
              <div className="flex gap-3 items-center">
                <select
                  aria-label="Status"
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
                        {t.ref} · {labels[t.subject]}
                      </small>
                      <span className="text-xs">{labels[t.state]}</span>
                    </div>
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
                              {t.tags?.includes("late") ? "Overdue" : "Follow up"} · {t.due}
                            </span>
                          )}
                          {t.tags?.includes("expired") && <span className="text-red-800">{tr("Quote expired","報價已過期","报价已过期")}</span>}
                        </div>
                      </>
                    ) : (
                      <div className="text-xs text-stone-500">{date(t.updated)}</div>
                    )}
                  </button>
                ))}
              </div>
              <div className="flex justify-between">
                {offset > 0 && <button onClick={() => setOffset(offset - 30)}>Previous</button>}
                {list.data?.items.length === 31 && <button onClick={() => setOffset(offset + 30)}>Next</button>}
              </div>
            </aside>
          )}
          <section className="min-w-0">
            {staff && active && r && active.version !== r.version && !busy && (
              <p role="status" className="p-3 bg-amber-50">
                Updated by another user. Refresh before continuing.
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
                    {r.quantity && " · " + r.quantity.toLocaleString() + " pcs"}
                  </h2>
                  <div>
                    {[r.contact.name, r.contact.company, r.contact.email, r.contact.phone]
                      .filter(Boolean)
                      .join(" · ")}
                  </div>
                  <p className="whitespace-pre-wrap">{r.message}</p>
                  {issued && r.state === "sent" && (
                    <div className="flex items-center gap-3 flex-wrap rounded bg-teal-50 p-3">
                      <b>
                        {issued.data.currency}{" "}
                        {issued.data.total?.toLocaleString("en-GB", { minimumFractionDigits: 2 })}
                      </b>
                      <span className="mr-auto">
                        {String(issued.data.until) < today() ? "Expired" : tr("Valid through","有效期至","有效期至")} · {issued.data.until}{" "}
                        (HK)
                      </span>
                      <Quotation ticket={r} quote={issued.data as Quote} issued={issued.at} />
                    </div>
                  )}
                  {r.snapshot && (
                    <details className="bg-stone-50 p-3">
                      <summary className="cursor-pointer">
                        Design at submission · {r.product} {String(r.snapshot.recipe?.finish_id || "")} ·{" "}
                        {Array.isArray(r.snapshot.recipe?.layers) ? r.snapshot.recipe.layers.length : 0}{" "}
                        {r.snapshot.recipe?.layers?.length === 1 ? "layer" : "layers"}
                      </summary>
                      <pre className="text-xs overflow-auto max-h-60">
                        {JSON.stringify(r.snapshot.recipe, null, 2)}
                      </pre>
                    </details>
                  )}
                  {staff && r.guest && (
                    <p className="text-stone-600 text-xs">
                      Guest · replies appear on their private link. Email address unverified. Follow up directly if
                      needed.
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
                      <select name="owner" aria-label="Owner" defaultValue={r.assigned || uid}>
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
                          ? (active.tags?.includes("late") ? "Overdue since " : "Follow up · ") + active.due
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
                            aria-label="Follow-up date"
                            type="date"
                            name="due"
                            min={today()}
                            required
                            defaultValue={active.due && active.due > today() ? active.due : today()}
                          />
                        </label>
                        <Button variant="outline">Set reminder</Button>
                        {active.due && (
                          <Button variant="ghost" type="button" onClick={() => void act("complete")}>
                            {tr("Mark done","完成跟進","完成跟进")}
                          </Button>
                        )}
                      </form>
                    ) : (
                      <p className="text-xs">Assign this case to yourself to manage reminders.</p>
                    )}
                    <p className="text-xs text-stone-600">
                      Internal only · changing this date does not extend a quote.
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
                          <b className="text-stone-800">{labels[ev.kind]}</b> · {ev.by}
                        </span>
                        <span>
                          {date(ev.at)} {ev.delivery && " · Email " + ev.delivery}
                        </span>
                      </div>
                      {ev.data.text && <p className="whitespace-pre-wrap">{ev.data.text}</p>}
                      {ev.kind === "sent" && (
                        <>
                          <QuoteCard ticket={r} quote={ev.data as Quote} issued={ev.at} />
                          {!staff && r.state === "sent" && ev.id === issued?.id && (
                            <div className="flex gap-2">
                              {String(ev.data.until) >= today() ? (
                                <Button
                                  onClick={() =>
                                    confirm("Accept this quotation and its terms?") && void act("accept")
                                  }
                                >
                                  {tr("Accept quote","接受報價","接受报价")}
                                </Button>
                              ) : (
                                <span>Expired · request a revision</span>
                              )}
                              <Button
                                variant="outline"
                                onClick={() => confirm("Decline this quotation?") && void act("decline")}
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
                  ["open", "accepted", "declined", "revision", "draft"].includes(r.state) && (
                    <Button
                      variant="outline"
                      onClick={() =>
                        confirm("Close this enquiry? Further replies will be disabled.") && void act("close")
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
  );
}

function QuoteCard({ ticket: r, quote: q, issued }: { ticket: Ticket; quote: Quote; issued?: string }) {
  return (
    <div className="bg-stone-50 my-3 p-4 space-y-2">
      <small>
        WIN-CYC / {r.ref} / {!issued ? "INTERNAL DRAFT" : "QUOTATION"} {q.number}
      </small>
      <div>
        {r.contact.company || r.contact.name} · {r.name || r.product || "Custom request"}
      </div>
      <div className="text-xl font-semibold">
        {q.currency} {q.total.toFixed(2)}
      </div>
      <div>
        {q.quantity} pcs × {q.price} · Lead time {q.days} days · Valid through {q.until} (HK)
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
  const expired = q && q.until < today();
  const editable =
    owner && (["open", "draft", "approved", "revision"].includes(r.state) || (r.state === "sent" && expired));
  if (!editable && !(r.state === "draft" && approve)) return null;
  return (
    <div className="border p-5 space-y-3">
      <small>QUOTATION · INTERNAL</small>
      {q && ["draft", "approved"].includes(r.state) && <QuoteCard ticket={r} quote={q} />}
      {editable && (
        <details open={!["draft", "approved"].includes(r.state)}>
          <summary className="cursor-pointer font-medium">
            {r.state === "open" ? "Prepare quotation" : "Edit terms & price"}
          </summary>
          <form
            className="space-y-3 mt-3"
            onSubmit={(e) => {
              e.preventDefault();
              const form = new FormData(e.currentTarget);
              void act("draft", {
                price,
                currency: String(form.get("currency")),
                days: String(form.get("days")),
                until: String(form.get("until")),
                text: String(form.get("terms")),
              });
            }}
          >
            <div className="grid gap-3 sm:grid-cols-4">
              <label>
                {tr("Currency","貨幣","货币")}
                <select name="currency" defaultValue={q?.currency || "HKD"}>
                  {["HKD", "USD", "EUR", "CNY"].map((k) => (
                    <option key={k}>{k}</option>
                  ))}
                </select>
              </label>
              <label>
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
              </label>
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
              {price && "Estimated total " + (Number(price) * Number(r.quantity)).toFixed(2)}
            </div>
          </form>
        </details>
      )}
      {expired && <p>Expired · update the validity date before issuing.</p>}
      {!expired &&
        r.state === "draft" &&
        (approve ? <Button onClick={() => void act("approve")}>{tr("Approve quote","批准報價","批准报价")}</Button> : <p>{tr("Awaiting approval","等待批准","等待批准")}</p>)}
      {!expired && r.state === "approved" && owner && (
        <Button onClick={() => confirm("Publish to the customer portal?") && void act("sent")}>
          {tr("Issue quote","發出報價","发出报价")} <ArrowRight className="ml-2" size={14} />
        </Button>
      )}
    </div>
  );
}
