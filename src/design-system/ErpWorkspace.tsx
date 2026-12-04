import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { BookOpen, Boxes, ClipboardCheck, Factory, LayoutGrid, Menu, Package, Receipt, ShoppingCart, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { toast } from "@/components/ui/sonner";
import { Gallery } from "./Gallery";
import { DocumentView, OperationsOverview, RegisterView } from "./ErpViews";
import { fixtureRecords, registers, type Decision, type RecordView, type Role } from "./erpRecords";

const navigation = [
  { id: "overview", name: "Overview", icon: LayoutGrid },
  { id: "sales", name: registers.sales.title, icon: Receipt },
  { id: "purchasing", name: registers.purchasing.title, icon: ShoppingCart },
  { id: "production", name: registers.production.title, icon: Factory },
  { id: "inventory", name: registers.inventory.title, icon: Package },
  { id: "quality", name: registers.quality.title, icon: ClipboardCheck },
  { id: "finance", name: registers.finance.title, icon: Wallet },
  { id: "master", name: registers.master.title, icon: Boxes },
  { id: "design", name: "Design system", icon: BookOpen },
] as const;

type WorkspacePage = (typeof navigation)[number]["id"];

function ModuleNav({ page, onNavigate }: { page: WorkspacePage; onNavigate?: () => void }) {
  return (
    <nav className="erp-module-nav" aria-label="ERP modules">
      {navigation.map(({ id, name, icon: Icon }) => (
        <Link key={id} to={id === "overview" ? "?" : `?module=${id}`} aria-current={page === id ? "page" : undefined} onClick={onNavigate}>
          <Icon aria-hidden="true" size={17} />{name}
        </Link>
      ))}
    </nav>
  );
}

export function ErpWorkspace() {
  const [params, setParams] = useSearchParams();
  const { hash } = useLocation();
  const [records, setRecords] = useState(fixtureRecords);
  const [role, setRole] = useState<Role>("viewer");
  const [menuOpen, setMenuOpen] = useState(false);
  const main = useRef<HTMLElement>(null);
  const navigatingFromSheet = useRef(false);

  const section = params.get("module");
  const page = navigation.find(({ id }) => id === section)?.id
    ?? (["#foundations", "#components", "#patterns"].includes(hash) ? "design" : "overview");
  const recordId = params.get("record");
  const document = records.find((record) => record.id === recordId && record.register === page);
  const rawView = params.get("view");
  const view: RecordView = rawView === "approvals" || rawView === "exceptions" ? rawView : "all";
  const query = params.get("q") ?? "";
  const currentPage = `${page}/${recordId ?? ""}`;
  const previousPage = useRef(currentPage);

  useEffect(() => {
    if (previousPage.current === currentPage) return;
    previousPage.current = currentPage;
    window.scrollTo(0, 0);
    main.current?.focus({ preventScroll: true });
  }, [currentPage]);

  function setFilters(nextView: RecordView, nextQuery: string, replace = false) {
    const next = new URLSearchParams(params);
    if (nextView === "all") next.delete("view");
    else next.set("view", nextView);
    if (nextQuery) next.set("q", nextQuery);
    else next.delete("q");
    setParams(next, { replace });
  }

  function decide(id: string, decision: Decision, reason: string) {
    if (role !== "approver" || (decision === "Returned" && !reason) || !records.some((record) => record.id === id && record.pendingApproval)) return;
    const when = new Date().toISOString();
    setRecords((current) => current.map((record) => (
      record.id === id && record.pendingApproval ? {
        ...record, state: decision, pendingApproval: false,
        activity: [
          { what: `Awaiting approval → ${decision}`, when, who: "Sales approver", details: reason || "Quotation approved for issue." },
          ...(record.activity ?? []),
        ],
      } : record
    )));
    toast.success(`Quotation ${decision.toLowerCase()}`);
  }

  function createOrder(quotationId: string) {
    if (role !== "approver") return;
    const when = new Date().toISOString();
    setRecords((current) => {
      const quote = current.find((record) => record.id === quotationId);
      if (!quote || quote.type !== "Quotation" || quote.state !== "Approved") return current;
      const nextNumber = Math.max(2088, ...current.filter((record) => record.id.startsWith("SO-")).map((record) => Number(record.id.slice(3)))) + 1;
      const orderId = `SO-${nextNumber}`;
      const order = {
        ...quote,
        id: orderId,
        type: "Sales order",
        name: quote.name.replace(/ quotation$/, " order"),
        state: "Confirmed",
        owner: "Order desk",
        related: [quote.id, ...quote.related],
        activity: [{ who: "Sales approver", when, what: "Order created", details: `Created from accepted quotation ${quote.id}.` }],
      };
      return [...current.map((record) => record.id === quotationId ? {
        ...record, state: "Converted", related: [...record.related, orderId],
        activity: [
          { who: "Sales approver", when, what: "Approved → Converted", details: `Customer acceptance recorded and sales order ${orderId} created.` },
          ...(record.activity ?? []),
        ],
      } : record), order];
    });
  }

  const registerParams = new URLSearchParams(params);
  registerParams.delete("record");

  return (
    <div className="erp-shell">
      <a href="#erp-main" className="erp-skip">Skip to content</a>
      <aside className="erp-sidebar">
        <div className="erp-brand"><span className="erp-brand-mark" aria-hidden="true"><Boxes size={18} /></span><span>WIN-CYC<small>Enterprise operations</small></span></div>
        <ModuleNav page={page} />
      </aside>
      <div className="erp-body">
        <header className="erp-topbar">
          <div className="erp-context">
            <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
              <SheetTrigger asChild><Button variant="outline" size="icon" className="erp-mobile-menu" aria-label="Open modules"><Menu aria-hidden="true" /></Button></SheetTrigger>
              <SheetContent side="left" className="erp-mobile-sheet" onCloseAutoFocus={(event) => {
                if (navigatingFromSheet.current) {
                  navigatingFromSheet.current = false;
                  event.preventDefault();
                  main.current?.focus({ preventScroll: true });
                }
              }}>
                <SheetTitle>WIN-CYC modules</SheetTitle>
                <SheetDescription>Choose an operations area.</SheetDescription>
                <ModuleNav page={page} onNavigate={() => {
                  navigatingFromSheet.current = true;
                  setMenuOpen(false);
                }} />
              </SheetContent>
            </Sheet>
            <span className="erp-entity">WIN-CYC Group <span>Hong Kong</span></span>
          </div>
          <div className="erp-role">
            <Label htmlFor="erp-role">Preview role</Label>
            <Select value={role} onValueChange={(value: Role) => setRole(value)}>
              <SelectTrigger id="erp-role"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="viewer">Operations viewer</SelectItem>
                <SelectItem value="approver">Sales approver</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </header>
        <main id="erp-main" ref={main} tabIndex={-1} className="erp-content">
          {page === "design" ? <Gallery /> : page === "overview" ? <OperationsOverview records={records} view={view} /> : (
            recordId && !document ? (
              <section className="erp-panel erp-empty"><h1>Document unavailable</h1><Link className="erp-record-link mt-3" to={`?${registerParams}`}>Return to {registers[page].title}</Link></section>
            ) : document ? (
              <DocumentView key={document.id} record={document} records={records} role={role} decide={decide} createOrder={createOrder} returnTo={`?${registerParams}`} />
            ) : (
              <RegisterView key={page} register={page} records={records} query={query} view={view} params={params} setFilters={setFilters} />
            )
          )}
        </main>
      </div>
    </div>
  );
}
