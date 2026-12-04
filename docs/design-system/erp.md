# WIN-CYC ERP design patterns

The ERP workbench demonstrates how a garment-trim order moves from a quotation to production, lot inspection, fulfilment, and invoicing. Use it to review document structure and operational decisions with sales, purchasing, production, quality, and finance. The workbench's companies, transactions, assignments, and approvals are local fixtures. Approval and conversion update the linked preview records until reload.

## Research and design choices

| ERP reference | Pattern in the WIN-CYC preview |
| --- | --- |
| SAP Fiori distinguishes an overview, a list report or worklist, and an object page. | Start with an exceptions and approvals workbench. Give each department a searchable register and each business document a persistent URL, summary, lines, related documents, and activity. [SAP Fiori design guidelines](https://learning.sap.com/courses/ui-development-with-sap-fiori/working-with-sap-fiori-design-guidelines_ab11c169-54de-4f51-87b9-f61c8a5198be) |
| Dynamics 365 exposes assigned work and tracks the status and history of document workflows. | Make the assignee and next decision visible in lists and records. Preview a Sales approver and an Operations viewer. Require a reason when returning a quotation and record each decision in the preview activity log. Convert an approved quotation to a linked sales order after confirming customer acceptance. [Dynamics 365 workflow system](https://learn.microsoft.com/en-us/dynamics365/fin-ops-core/fin-ops/organization-administration/overview-workflow-system) · [Workspace navigation](https://learn.microsoft.com/en-us/dynamics365/fin-ops-core/dev-itpro/user-interface/page-navigation) |
| Odoo connects product configuration and bills of materials to manufacturing, and permits checks on a production order or an inventory lot. | Include a versioned bill of materials reference, an output lot, a measurable inspection criterion, and the inventory hold it causes. Keep the product master separate from the transaction. [Odoo manufacturing configuration](https://www.odoo.com/documentation/19.0/applications/inventory_and_mrp/manufacturing/basic_setup/configure_manufacturing_product.html) · [Quality checks](https://www.odoo.com/documentation/19.0/applications/inventory_and_mrp/quality/quality_management/quality_checks.html) |
| Odoo's three-way matching uses the purchase order, receipt, and supplier bill when deciding whether a bill should be paid. | Give ordered, received, and billed quantities their own fields. Flag a short receipt and link the bill to its purchasing and receipt documents. [Odoo bill control policies](https://www.odoo.com/documentation/19.0/applications/inventory_and_mrp/purchase/manage_deals/control_bills.html) |

## Record families and ownership

| Module | Records and work |
| --- | --- |
| Overview | Assigned approvals, exceptions, actionable counts, and links to the underlying documents. |
| Sales | Quotation, sales order, customer reference, approved design revision, quantities, due date, and fulfilment status. |
| Purchasing | Purchase order, supplier, material quantities and cost, inbound receipt, and linked vendor bill. |
| Production | Manufacturing order, bill of materials revision, input lots, work centre, and output lot. |
| Inventory | Receipts, stock lots, usable and held quantities, location, and shipment. |
| Quality | Inspection, criterion, measured result, disposition, and linked manufacturing order or lot. |
| Finance | Customer invoice, vendor bill, explicit currency, amounts, and reconciliation exceptions. |
| Master data | Item, revision, description, variant, finish, compliance, and sample bill of materials. |

**Implemented in the product.** Catalogue administration manages product records, variants, finishes, and taxonomy. Designer Studio manages design work and design versions. A design quote request schema exists. Treat it as a potential upstream integration point and validate the task UI and permissions before integrating. [Catalogue editor](../../src/pages/admin/AdminProductEditor.tsx) · [Design and quote schema](../../supabase/migrations/20260917120000_designer_studio_phase1.sql) · [Studio Workspace](../../src/pages/DesignerStudioWorkspace.tsx)

**Proposed for production.** Sales execution, purchasing, bills of materials, stock transactions, quality dispositions, and finance posting need a transactional system of record. Define authoritative owners, legal-entity scoping, role permissions, and document transitions before enabling writes. Inventory movements and financial postings need idempotency, atomicity, and a server-side audit trail. Reversals should preserve the original documents and point to their corrections.

## Component contracts

- **Worklist and exceptions.** Keep the active view and count tied to the same filter. Show a record ID, state, owner, and blocking reason. Give search and sorting accessible controls. On narrow screens, contain horizontal scrolling within a labelled table region.
- **Record page.** Keep the document ID, type, status, organisation context, and available next action near the title. Separate the header from line items and related documents. Use stable references for revisions, customer orders, and lot numbers.
- **Statuses and decisions.** Use text for the lifecycle state and a separate explanation for exceptions. Display why a decision is unavailable. Record the actor, timestamp, previous state, new state, and reason for consequential transitions. The role switch in the gallery is an example of permission-sensitive UI.
- **Operational values.** Put units beside quantities and ISO currency codes beside amounts. Keep document, line, lot, and accounting dates distinct. Distinguish a planned quantity, a recorded quantity, and an available quantity.
- **Record relationships.** Link the immediate upstream and downstream documents. Preserve line-level lineage for partial receipts, split fulfilment, material substitutions, and lot allocation in a production implementation.

[Interactive entry](../../design-system.html) · [ERP workbench](../../src/design-system/ErpWorkspace.tsx) · [Fixture records](../../src/design-system/erpRecords.ts)
