export const registers = {
  sales: { title: "Sales", description: "Quotations, customer orders, and fulfilment commitments." },
  purchasing: { title: "Purchasing", description: "Supplier commitments, inbound quantities, and billing references." },
  production: { title: "Production", description: "Manufacturing orders, material requirements, and output." },
  inventory: { title: "Inventory", description: "Receipts, stock lots, availability, and shipment records." },
  quality: { title: "Quality", description: "Inspections, measurements, and dispositions." },
  finance: { title: "Finance", description: "Customer invoices, vendor bills, and reconciliation exceptions." },
  master: { title: "Master data", description: "Item specifications and bills of materials." },
} as const;

export type Register = keyof typeof registers;
export type RecordView = "all" | "approvals" | "exceptions";
export type Role = "viewer" | "approver";
export type Decision = "Approved" | "Returned";

export interface Activity {
  who: string;
  when: string;
  what: string;
  details: string;
}

export interface ErpRecord {
  id: string;
  register: Register;
  type: string;
  name: string;
  party: string;
  owner: string;
  date: string;
  state: string;
  issue?: string;
  pendingApproval?: boolean;
  fields: Record<string, string>;
  lines: { code: string; item: string; quantity: string; detail: string }[];
  related: string[];
  activity?: Activity[];
}

const buckle = { code: "HW-250", item: "25 mm brushed brass buckle" };
const sample = { code: "BT-104", item: "18 mm four-hole metal button" };

export const fixtureRecords: ErpRecord[] = [
  { id: "QT-1042", register: "sales", type: "Quotation", name: "Brass buckle pilot quotation", party: "Northline Apparel", owner: "Sales approver", date: "2026-12-07", state: "Awaiting approval", pendingApproval: true,
    fields: { "Customer reference": "NL-W27-088", "Design revision": "DS-BUCKLE · v3", "Delivery terms": "FCA Hong Kong", Total: "HKD 9,600.00" },
    lines: [{ ...buckle, quantity: "1,200 pcs", detail: "HKD 8.00 / pc" }], related: ["HW-250"], activity: [{ who: "Sales coordinator", when: "2026-12-04T02:30:00Z", what: "Submitted for approval", details: "Pilot pricing and lead time are ready for review." }] },
  { id: "SO-2086", register: "sales", type: "Sales order", name: "Winter hardware replenishment", party: "Northline Apparel", owner: "Order desk", date: "2026-12-12", state: "On hold", issue: "Lot quality hold blocks shipment",
    fields: { "Customer reference": "NL-W26-114", "Design revision": "DS-BUCKLE · v3", "Available to ship": "0 pcs", Total: "HKD 38,400.00" },
    lines: [{ ...buckle, quantity: "4,800 pcs", detail: "HKD 8.00 / pc" }], related: ["HW-250", "MO-0714", "SHP-0129", "INV-0328"] },
  { id: "SO-2088", register: "sales", type: "Sales order", name: "Four-hole button samples", party: "Harbour Garment", owner: "Order desk", date: "2026-12-09", state: "Confirmed",
    fields: { "Customer reference": "HG-2016", Total: "HKD 750.00" }, lines: [{ ...sample, quantity: "250 pcs", detail: "HKD 3.00 / pc" }], related: ["BT-104"] },
  { id: "PO-0571", register: "purchasing", type: "Purchase order", name: "Brass body supply", party: "East Asia Metals", owner: "Procurement", date: "2026-12-06", state: "Part received",
    fields: { Ordered: "5,000 pcs", Received: "4,800 pcs", Remaining: "200 pcs", Total: "HKD 21,000.00" }, lines: [{ code: "RM-BB25", item: "Raw brass buckle body", quantity: "5,000 pcs", detail: "HKD 4.20 / pc" }], related: ["RCV-0214", "BILL-0182", "MO-0714"] },
  { id: "MO-0714", register: "production", type: "Manufacturing order", name: "Buckle finishing and assembly", party: "Finishing workshop", owner: "Production planner", date: "2026-12-10", state: "Quality hold", issue: "Output lot failed the width check",
    fields: { "Bill of materials": "BOM-250 rev. 03", "Work centre": "Brushing and assembly", "Output lot": "LOT-0241", "Produced quantity": "4,800 pcs" },
    lines: [{ code: "RM-BB25", item: "Raw brass buckle body", quantity: "4,800 pcs", detail: "Input lot RAW-0172" }, { ...buckle, quantity: "4,800 pcs", detail: "Output lot LOT-0241" }], related: ["SO-2086", "BOM-250", "RCV-0214", "LOT-0241", "QC-0163"] },
  { id: "RCV-0214", register: "inventory", type: "Receipt", name: "Inbound brass bodies", party: "Hong Kong warehouse", owner: "Receiving", date: "2026-12-06", state: "Received",
    fields: { "Input lot": "RAW-0172", "Location": "HK / Raw materials", "Received quantity": "4,800 pcs" },
    lines: [{ code: "RM-BB25", item: "Raw brass buckle body", quantity: "4,800 pcs", detail: "200 pcs remain open on PO-0571" }], related: ["PO-0571", "MO-0714", "BILL-0182"] },
  { id: "LOT-0241", register: "inventory", type: "Stock lot", name: "Finished buckle lot", party: "Hong Kong warehouse", owner: "Inventory control", date: "2026-12-10", state: "Quarantined",
    fields: { "Location": "HK / Quality hold", "Quantity on hand": "4,800 pcs", Available: "0 pcs", Held: "4,800 pcs" },
    lines: [{ ...buckle, quantity: "4,800 pcs", detail: "Release pending QC disposition" }], related: ["HW-250", "MO-0714", "QC-0163", "SHP-0129"] },
  { id: "SHP-0129", register: "inventory", type: "Shipment", name: "Northline delivery", party: "Northline Apparel", owner: "Dispatch", date: "2026-12-12", state: "Waiting for release",
    fields: { "Ship from": "Hong Kong warehouse", "Allocated lot": "LOT-0241", "Dispatched quantity": "0 pcs" },
    lines: [{ ...buckle, quantity: "4,800 pcs", detail: "Planned shipment" }], related: ["SO-2086", "LOT-0241", "INV-0328"] },
  { id: "QC-0163", register: "quality", type: "Inspection", name: "Buckle opening width", party: "Finishing workshop", owner: "Quality inspector", date: "2026-12-10", state: "Failed", issue: "25.42 mm exceeds the 25.20 mm upper limit",
    fields: { Specification: "25.00 ± 0.20 mm", Measured: "25.42 mm", Disposition: "Quarantine pending review", "Affected lot": "LOT-0241" },
    lines: [{ ...buckle, quantity: "5 pcs sampled", detail: "1 of 5 measurements outside tolerance" }], related: ["MO-0714", "LOT-0241"] },
  { id: "INV-0328", register: "finance", type: "Customer invoice", name: "Northline replenishment", party: "Northline Apparel", owner: "Accounts receivable", date: "2026-12-12", state: "Draft",
    fields: { Currency: "HKD", "Draft amount": "HKD 38,400.00", "Posting condition": "Dispatch confirmation" },
    lines: [{ ...buckle, quantity: "4,800 pcs", detail: "HKD 38,400.00" }], related: ["SO-2086", "SHP-0129"] },
  { id: "BILL-0182", register: "finance", type: "Vendor bill", name: "East Asia Metals invoice", party: "East Asia Metals", owner: "Accounts payable", date: "2026-12-08", state: "Match exception", issue: "5,000 pcs billed against 4,800 pcs received",
    fields: { Ordered: "5,000 pcs", Received: "4,800 pcs", Billed: "5,000 pcs", "Unmatched value": "HKD 840.00" },
    lines: [{ code: "RM-BB25", item: "Raw brass buckle body", quantity: "5,000 pcs", detail: "HKD 21,000.00 billed" }], related: ["PO-0571", "RCV-0214"] },
  { id: "HW-250", register: "master", type: "Item", name: buckle.item, party: "Hardware", owner: "Catalogue team", date: "2026-12-01", state: "Active",
    fields: { Finish: "Brushed brass", "Base unit": "Piece (pc)", "Design revision": "v3", "Opening width": "25.00 ± 0.20 mm" }, lines: [], related: ["BOM-250", "SO-2086", "LOT-0241"] },
  { id: "BT-104", register: "master", type: "Item", name: sample.item, party: "Buttons", owner: "Catalogue team", date: "2026-12-01", state: "Active",
    fields: { Finish: "Polished nickel", "Base unit": "Piece (pc)", Diameter: "18.00 mm" }, lines: [], related: ["SO-2088"] },
  { id: "BOM-250", register: "master", type: "Bill of materials", name: "Brass buckle assembly v3", party: "Hardware", owner: "Product engineering", date: "2026-12-01", state: "Active",
    fields: { Revision: "03", Output: "1 pc · HW-250", Operations: "Brush, assemble, inspect" },
    lines: [{ code: "RM-BB25", item: "Raw brass buckle body", quantity: "1 pc / assembly", detail: "Brass" }], related: ["HW-250", "MO-0714"] },
];
