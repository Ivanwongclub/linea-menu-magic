import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowDown, ArrowRight, ArrowUp } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { registers, type Decision, type ErpRecord, type RecordView, type Register, type Role } from "./erpRecords";

const viewNames = { all: "All records", approvals: "Approvals", exceptions: "Exceptions" } as const;

const readableDate = new Intl.DateTimeFormat("en-HK", { dateStyle: "medium", timeZone: "Asia/Hong_Kong" });
const readableTime = new Intl.DateTimeFormat("en-HK", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Hong_Kong" });

function recordLink(record: ErpRecord, current?: URLSearchParams) {
  const params = new URLSearchParams(current?.get("module") === record.register ? current : undefined);
  params.set("module", record.register);
  params.set("record", record.id);
  return `?${params}`;
}

function filterRecords(records: ErpRecord[], view: RecordView) {
  if (view === "approvals") return records.filter((record) => record.pendingApproval);
  if (view === "exceptions") return records.filter((record) => record.issue);
  return records;
}

function RecordStatus({ record }: { record: ErpRecord }) {
  return <Badge variant="outline" className="erp-status" data-tone={record.issue ? "issue" : record.pendingApproval ? "review" : "neutral"}>{record.state}</Badge>;
}

function RegisterTable({ records, caption, params, ascending, onSort }: {
  records: ErpRecord[];
  caption: string;
  params?: URLSearchParams;
  ascending?: boolean;
  onSort?: () => void;
}) {
  const SortIcon = ascending ? ArrowUp : ArrowDown;
  return (
    <div className="erp-table-scroll" role="region" aria-label={caption} tabIndex={0}>
      <Table>
        <TableCaption className="sr-only">{caption}</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead scope="col">Document</TableHead>
            <TableHead scope="col">Status</TableHead>
            <TableHead scope="col">Party or location</TableHead>
            <TableHead scope="col">Assigned to</TableHead>
            <TableHead scope="col" aria-sort={onSort ? (ascending ? "ascending" : "descending") : undefined}>
              {onSort ? <Button size="sm" variant="ghost" className="px-0" onClick={onSort}>Target date <SortIcon aria-hidden="true" /></Button> : "Target date"}
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {records.map((record) => (
            <TableRow key={record.id}>
              <TableCell>
                <Link className="erp-record-link" to={recordLink(record, params)}>
                  <span className="erp-id">{record.id}</span>
                  <span>{record.name}</span>
                </Link>
                {record.issue && <p className="erp-subtext mt-1">{record.issue}</p>}
              </TableCell>
              <TableCell><RecordStatus record={record} /></TableCell>
              <TableCell>{record.party}</TableCell>
              <TableCell>{record.owner}</TableCell>
              <TableCell className="whitespace-nowrap tabular-nums"><time dateTime={record.date}>{readableDate.format(new Date(record.date))}</time></TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

export function OperationsOverview({ records, view }: { records: ErpRecord[]; view: RecordView }) {
  const actionQueue = filterRecords(records, view).filter((record) => record.pendingApproval || record.issue);
  const flow = ["SO-2086", "MO-0714", "QC-0163", "SHP-0129", "INV-0328"];
  return (
    <>
      <div className="erp-page-heading">
        <div><h1>Operations workbench</h1><p>Review assigned work and resolve issues across the order lifecycle.</p></div>
      </div>
      <div className="erp-metrics">
        {(["all", "approvals", "exceptions"] as const).map((item) => (
          <Link key={item} to={item === "all" ? "?" : `?view=${item}`} aria-current={view === item ? "true" : undefined} className="erp-metric">
            <span>{item === "all" ? "Action queue" : item === "approvals" ? "Pending approvals" : "Open exceptions"}</span>
            <ArrowRight aria-hidden="true" size={16} />
            <strong>{item === "all" ? records.filter((record) => record.issue || record.pendingApproval).length : filterRecords(records, item).length}</strong>
          </Link>
        ))}
      </div>
      <section className="erp-panel" aria-labelledby="queue-title">
        <header className="erp-panel-heading"><h2 id="queue-title">{view === "all" ? "Action queue" : viewNames[view]}</h2><p>{actionQueue.length} {actionQueue.length === 1 ? "document" : "documents"} requiring attention</p></header>
        {actionQueue.length ? <RegisterTable records={actionQueue} caption="Operations action queue" /> : <p className="erp-empty" role="status">This queue is clear.</p>}
      </section>
      <section className="erp-panel" aria-labelledby="order-flow">
        <header className="erp-panel-heading"><h2 id="order-flow">Winter hardware replenishment</h2><p>Northline Apparel · Connected documents</p></header>
        <ol className="erp-flow">
          {flow.map((id) => {
            const record = records.find((item) => item.id === id);
            if (!record) return null;
            return (
              <li key={id}>
                <Link className="erp-flow-link" to={recordLink(record)}>
                  <span>{record.type}</span><ArrowRight aria-hidden="true" size={14} />
                  <span className="erp-id">{record.id}</span>
                  <RecordStatus record={record} />
                </Link>
              </li>
            );
          })}
        </ol>
      </section>
    </>
  );
}

export function RegisterView({ records, register, query, view, params, setFilters }: {
  records: ErpRecord[];
  register: Register;
  query: string;
  view: RecordView;
  params: URLSearchParams;
  setFilters: (view: RecordView, query: string, replace?: boolean) => void;
}) {
  const [ascending, setAscending] = useState(true);
  const visible = filterRecords(records.filter((record) => record.register === register), view)
    .filter((record) => `${record.id} ${record.name} ${record.party} ${record.state} ${record.owner}`.toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a, b) => (ascending ? 1 : -1) * a.date.localeCompare(b.date));
  const { title, description } = registers[register];
  return (
    <>
      <div className="erp-page-heading"><div><h1>{title}</h1><p>{description}</p></div></div>
      <section className="erp-panel" aria-label={`${title} register`}>
        <div className="erp-filters">
          <div className="erp-search">
            <Label htmlFor="erp-search">Search documents</Label>
            <Input id="erp-search" type="search" placeholder="ID, name, party or status" value={query} onChange={(event) => setFilters(view, event.target.value, true)} />
          </div>
          <div className="erp-view-filters" role="group" aria-label="Record view">
            {(["all", "approvals", "exceptions"] as const).map((item) => (
              <Button key={item} size="sm" variant={item === view ? "default" : "outline"} aria-pressed={item === view} onClick={() => setFilters(item, query)}>{viewNames[item]}</Button>
            ))}
          </div>
        </div>
        <p className="erp-result-count" role="status">{visible.length} {visible.length === 1 ? "document" : "documents"}</p>
        {visible.length ? <RegisterTable records={visible} caption={`${title} documents`} params={params} ascending={ascending} onSort={() => setAscending((value) => !value)} /> : (
          <div className="erp-empty"><p>No documents match this view.</p><Button variant="outline" className="mt-3" onClick={() => setFilters("all", "")}>Clear filters</Button></div>
        )}
      </section>
    </>
  );
}

export function DocumentView({ record, records, returnTo, role, decide, createOrder }: {
  record: ErpRecord;
  records: ErpRecord[];
  returnTo: string;
  role: Role;
  decide: (id: string, decision: Decision, reason: string) => void;
  createOrder: (id: string) => void;
}) {
  const salesOrder = records.find((item) => item.type === "Sales order" && record.related.includes(item.id));
  return (
    <>
      <nav className="erp-breadcrumb" aria-label="Breadcrumb"><Link to={returnTo}>{registers[record.register].title}</Link><span aria-hidden="true">/</span><span aria-current="page">{record.id}</span></nav>
      <div className="erp-page-heading">
        <div>
          <div className="erp-record-type"><span>{record.type}</span><span aria-hidden="true">·</span><span className="erp-id">{record.id}</span><RecordStatus record={record} /></div>
          <h1>{record.name}</h1>
          <p>{record.party} · {record.owner}</p>
        </div>
        {record.pendingApproval && role === "approver" && <DecisionDialog record={record} decide={decide} />}
        {record.type === "Quotation" && record.state === "Approved" && !salesOrder && role === "approver" && (
          <ConvertQuotation record={record} createOrder={createOrder} />
        )}
      </div>
      {(record.state === "Approved" || record.state === "Returned") && (
        <p id="erp-review-result" tabIndex={-1} className="erp-notice">Quotation {record.state.toLowerCase()}. The decision is recorded in Activity.</p>
      )}
      {record.type === "Quotation" && salesOrder && (
        <p id="erp-order-result" tabIndex={-1} className="erp-notice">
          Customer acceptance recorded. <Link className="erp-record-link" to={recordLink(salesOrder)}>Open sales order {salesOrder.id}</Link>
        </p>
      )}
      {record.pendingApproval && role === "viewer" && <p className="erp-notice">This quotation is assigned to the Sales approver for a decision.</p>}
      {record.issue && <Alert className="erp-exception"><AlertTitle>Operational exception</AlertTitle><AlertDescription>{record.issue}</AlertDescription></Alert>}
      <section className="erp-panel" aria-labelledby="document-summary">
        <header className="erp-panel-heading"><h2 id="document-summary">Document summary</h2></header>
        <dl className="erp-summary">
          {Object.entries(record.fields).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
        </dl>
      </section>
      <Tabs className="erp-panel" defaultValue="lines">
        <TabsList aria-label="Document details" className="erp-document-tabs">
          <TabsTrigger value="lines">Line items</TabsTrigger>
          <TabsTrigger value="related">Related documents</TabsTrigger>
          <TabsTrigger value="activity">Activity</TabsTrigger>
        </TabsList>
        <TabsContent value="lines">
          {record.lines.length ? <div className="erp-table-scroll" role="region" aria-label="Document line items" tabIndex={0}>
            <Table>
              <TableCaption className="sr-only">Line items for {record.id}</TableCaption>
              <TableHeader><TableRow><TableHead scope="col">Item</TableHead><TableHead scope="col" className="text-right">Quantity</TableHead><TableHead scope="col">Details</TableHead></TableRow></TableHeader>
              <TableBody>{record.lines.map((line) => <TableRow key={line.code}>
                <TableCell><span className="erp-id">{line.code}</span><br />{line.item}</TableCell>
                <TableCell className="text-right tabular-nums">{line.quantity}</TableCell><TableCell>{line.detail}</TableCell>
              </TableRow>)}</TableBody>
            </Table>
          </div> : <p className="erp-empty">This record has no line items.</p>}
        </TabsContent>
        <TabsContent value="related">
          <ul className="erp-activity">
            {record.related.map((id) => {
              const related = records.find((item) => item.id === id);
              return related && <li key={id}>
                <Link className="erp-record-link" to={recordLink(related)}><span className="erp-id">{id}</span><span>{related.type} · {related.name}</span></Link><RecordStatus record={related} />
              </li>;
            })}
          </ul>
        </TabsContent>
        <TabsContent value="activity">
          {record.activity?.length ? <ol className="erp-activity">
            {record.activity.map((event) => <li key={event.when}>
              <div><strong>{event.what}</strong><p>{event.details}</p></div>
              <div className="erp-subtext">{event.who} · <time dateTime={event.when}>{readableTime.format(new Date(event.when))}</time></div>
            </li>)}
          </ol> : <p className="erp-empty">There is no activity in this sample document.</p>}
        </TabsContent>
      </Tabs>
    </>
  );
}

function DecisionDialog({ record, decide }: { record: ErpRecord; decide: (id: string, decision: Decision, reason: string) => void }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  return (
    <Dialog open={open} onOpenChange={(value) => {
      setOpen(value);
      if (!value) setReason("");
    }}>
      <DialogTrigger asChild><Button>Review quotation</Button></DialogTrigger>
      <DialogContent className="w-[calc(100%-2rem)]" onCloseAutoFocus={(event) => {
        if (document.getElementById("erp-review-result")) {
          event.preventDefault();
          document.getElementById("erp-review-result")?.focus();
        }
      }}>
        <DialogTitle>Review {record.id}</DialogTitle>
        <DialogDescription>Approve the quotation or return it to Sales with a reason.</DialogDescription>
        <div className="grid gap-2">
          <Label htmlFor="erp-decision-reason">Reason (required to return)</Label>
          <Textarea id="erp-decision-reason" value={reason} onChange={(event) => setReason(event.target.value)} />
        </div>
        <DialogFooter className="gap-2">
          <Button variant="outline" disabled={!reason.trim()} onClick={() => {
            setOpen(false);
            decide(record.id, "Returned", reason.trim());
          }}>Return to sales</Button>
          <Button onClick={() => {
            setOpen(false);
            decide(record.id, "Approved", reason.trim());
          }}>Approve quotation</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ConvertQuotation({ record, createOrder }: { record: ErpRecord; createOrder: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const [accepted, setAccepted] = useState(false);
  return (
    <Dialog open={open} onOpenChange={(value) => {
      setOpen(value);
      if (!value) setAccepted(false);
    }}>
      <DialogTrigger asChild><Button>Create sales order</Button></DialogTrigger>
      <DialogContent className="w-[calc(100%-2rem)]" onCloseAutoFocus={(event) => {
        const result = document.getElementById("erp-order-result");
        if (result) {
          event.preventDefault();
          result.focus();
        }
      }}>
        <DialogTitle>Convert {record.id} to a sales order</DialogTitle>
        <DialogDescription>Copy the customer reference, design revision, and approved lines into a new sales order.</DialogDescription>
        <div className="flex items-center gap-2 py-2">
          <Checkbox id="erp-customer-acceptance" checked={accepted} onCheckedChange={(value) => setAccepted(value === true)} className="size-6 shrink-0" />
          <Label htmlFor="erp-customer-acceptance">The customer accepted this quotation</Label>
        </div>
        <DialogFooter>
          <Button disabled={!accepted} onClick={() => {
            setOpen(false);
            createOrder(record.id);
          }}>Confirm and create order</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
