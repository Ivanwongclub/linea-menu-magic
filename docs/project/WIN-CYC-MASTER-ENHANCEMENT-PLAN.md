# WIN-CYC Master Enhancement Plan v1.3 — consolidated P0 audit

**Date:** 4 December 2026 (Hong Kong)
**Audience:** Owner and Codex engineering team
**Status:** P0 and AUD-01–15 completed on the local baseline. Implementation approval is pending.

This plan carries forward the v1.2 requirements and records the v1.3 owner decisions on libraries, brand access, CMS, artwork exports and RFQs. Sections 11–24 form the audit and decision register. See [BUILD_PLAN.md](BUILD_PLAN.md) for the existing hosted-schema and security workstream and [the G1 calibration record](../3d-editor/wincyc-g1-calibration.md) for detailed engineering results.

## 1. Objective and scope

Enhance the existing WIN-CYC digital product and Designer Studio platform through realistic factory finish calibration, customer-adjustable materials, expanded product models, consistent static imagery and a unified Product Catalogue / Trim Library. Preserve the existing website, editor, business workflows and qualified functionality. This is not a general website redesign.

The Material & Finish Lab has two objectives: (1) obtain the closest practical digital match to real manufactured finishes using traceable physical references and controlled viewing conditions; (2) make the resulting material capabilities available to users directly inside the 3D editor. A customer can start from an official finish and modify eligible properties with live feedback, without modifying the official factory preset. Visual simulation is not manufacturing approval or a guarantee of exact physical appearance.

## 2. Baseline and source hierarchy

Current baseline on 4 December 2026 (Hong Kong): `Ivanwongclub/linea-menu-magic` on `dev`, HEAD `a187d85fcbe3ee4f3858241f311981e576a7e97c`. Local `origin/dev` and GitHub `refs/heads/dev` are `b57a5ca53683e05c7f88af85b00601acdaff4bb1`. At v1.3 entry the checkout was four commits ahead and zero behind, with the existing unstaged link in `docs/project/BUILD_PLAN.md` and the untracked v1.2 P0 plan. Both were carried forward. No application files were dirty. The earlier evidence pack is anchored to `b57a5ca`.

Local Vite serves `http://127.0.0.1:4185` against local Supabase at `http://127.0.0.1:54321`. The documented frontend deployment target is Lovable Publish for `www.wincyc.com`. The deployed revision and hosted database configuration remain unverified.

G1-R4B-R02 and G1-R5B-R01 are preserved at `b57a5ca`. Factory visual approval remains pending. The four later editor commits are listed in AUD-01 and remain local. Prior rendering evidence is retained at its original baseline.

V1.3 owner brief SHA-256 `fc811f34b4ea9f2718b48c9359362d3c825a8bb4e0ae7de97e12966af0371af5`. V1.2 source plan SHA-256 `4b70ec7da81e9de4f33947dec965004b6ae158dbf9ab540556afb02440eda73e`. Evidence pack SHA-256 `56ed0484223b43cfc24ed0cb8f5a0ef1fdf6190742dd4382756440fcd41d1609`. The owner-approved decisions, present source, [build plan](BUILD_PLAN.md), [earlier codebase audit](CODEBASE_AUDIT.md), [G1 calibration record](../3d-editor/wincyc-g1-calibration.md) and [finish taxonomy](../3d-editor/wincyc-finish-taxonomy.md) are the reconciliation sources. Hosted conclusions from prior audits retain their original dates and scope.

### Evidence-pack baseline, rechecked against local data

- 52 product records (27 active, 25 draft); 3 active public model-linked samples.
- 5 active families and 25 subcategories. Families: Soft Trims — Webbing & Tape; Laces & Ribbons; Metal & Hardware Accessories; Buttons; Zippers.
- 135 official factory finish codes CYC-0001–CYC-0135: 35 hanger plating, 70 roll plating, 27 painting, 3 eco plating. Three locally public finishes and three product links, all on the Shank Button. 135 approximate hex swatches, no verified photo swatch URLs in the captured dataset.
- 13 model file entries, 11 distinct payloads (7 OBJ, 2 STL, 2 GLB); scoped to the inspected local bucket and bundled collection, not every asset owned by the client.
- Eight experimental G1 recipes demonstrated on disc, sphere and close-up. Public catalogue and normal Studio still use established finish paths; G1 is development-only pending factory acceptance.
- Studio already has individual layer editing, colour and finish selection, text/logo, relief previews, surface zones, undo/redo and draft/version mechanisms. Full historical appearance replay, expanded physical materials and coordinated editing require further qualification. No saved design-version rows in the captured local dataset.

## 3. Execution order and gates

| Phase | Scope | Gate |
|---|---|---|
| P0 | Preserve current material and concurrent editor checkpoints | Reconcile current status, document remaining G1 tasks, do not advance material work merely to start assets |
| A01 | Read-only asset, catalogue, taxonomy, Studio and storage audit | Stable identities, duplicates, ownership, actual model metadata and data dependencies identified |
| A02 | Canonical product/asset architecture | Owner approval of any new schema/RLS/storage/publication semantics |
| A02-B | Brand authorization and isolation | Approved role and capability matrix, scoped storage delivery and local RLS/API evidence |
| A03 | Model onboarding and category mapping | Validated models and reviewed product metadata in staging manifest |
| A04 | Static image workflow and product seed preparation | Representative render approval; idempotent seed dry run; no duplicate products or unintended overwrites |
| A05 | Product Catalogue + Studio Trim Library integration | Same canonical product and revision resolve in both; correct eligible publication and finish rules |
| A06 | CMS library, brand assignment and independent visibility | Publish, scope and surface rules validated against both direct routes and listings |
| M01 | Resume G1 material/factory calibration | Approved reference recipes and documented supported surface mappings |
| M02 | Shared versioned material engine + customer customization | Common rendering path, official/custom identity and persistence verified |
| E01 | Object selection and layer architecture | Stable selectable identities, synchronized viewport and tree, preserved existing design behaviour |
| E02 | Multi-selection, bulk appearance and appearance copy | Atomic, undoable supported edits; incompatible surfaces handled explicitly |
| E03 | Cross-layer gradient | Discrete per-layer assignment, deterministic order, preview/apply/undo/save verification |
| E04 | Finished artwork exports | Approved formats, revision-based rendering, fidelity and download authorization |
| R01 | Design persistence and customer RFQ submission | Immutable resolvable submission and idempotent customer request flow |
| R02 | Sales RFQ queue and review | Authorized queue, assignment, preview and append-only quotations |
| R03 | RFQ lifecycle and collaboration | Validated role-bound transitions, clarification and formal revisions |
| R04 | Notifications and history | Scoped in-app events, approved email policy, retry and audit trail |
| Q01 | Integrated acceptance and handover | Reproducible appearance, cross-module parity, security, responsive workflows, owner/factory approval |

After P0, settle A02 and A02-B together before A03–A06 and follow the dependency order in §23 before broad material development. E01 can be reconciled with current concurrent editor work independently if safe, rather than repeating or overwriting it. Design revision/persistence requirements must be agreed in A02/M02 before new custom material and bulk/gradient writes are enabled. Factory review can occur in parallel without altering the paused engineering baseline.

## 4. Unified product and 3D asset workstream

### A01–A02: audit and single source of truth

Inspect `src/pages/Products.tsx`, `src/pages/ProductDetail.tsx`, `src/pages/DesignerStudioTrimLibrary.tsx`, `src/features/products/hooks/useProducts.ts`, `src/features/editor/lib/catalogueModel.ts`, `src/components/product/ProductModelStage.tsx`, existing Supabase schema/types and storage policies. Verify paths against current source.

The Product Catalogue and Designer Studio Trim Library must use the SAME canonical products, categories, SKUs, model references, image references and applicable finish definitions. The two Studio libraries are access-scoped views of the canonical Product Registry. A published product can be independently enabled for the catalogue or Studio. The current system already shares some product/taxonomy paths: extend those rather than replacing them unnecessarily.

Proposed logical entities, not mandatory new tables: Product, Category, Asset3D/AssetRevision, ProductVariant, AssetPreview, Finish/MaterialRevision, Studio compatibility metadata. Support legitimate multiple models/variants per product and legitimate reuse of an asset by different products. Deduplicate byte-identical payloads by SHA-256 where appropriate; never merge distinct SKUs merely because geometry matches. Stable immutable asset revision identifiers protect saved designs; do not remove referenced models. Preserve access controls and publication states.

### A03: onboarding and metadata

Inventory GLB/STL/OBJ plus dependent MTL/textures. Record checksum, provenance/rights, actual dimensions and units, axes/orientation, geometry and topology, named parts/material slots, model revision, compatibility and source product mapping. Preserve original files. Do not infer dimensions, product names, manufacturing specs or finish applicability from filenames alone. Flag missing owner data for review. Validate representative models in the installed renderer, including supported local preview paths.

Map against existing five-family/25-subcategory taxonomy; propose additions only when justified. Preserve existing SKUs and records. Do not automatically publish drafts or unrelated assets.

### A04: imagery and seed workflow

Generate static images from actual geometry with documented renderer version, model revision, material revision, camera, lighting, scale/framing, resolution and background. Start with approved front, perspective and thumbnail outputs. Use canonical shared image references; thumbnail derivatives are acceptable, unnecessary duplicate images are not. Preserve existing approved photography; do not overwrite without approval. Generate in a review/staging directory first. Batch workflow must be repeatable, cacheable and report failures individually. Use legacy/qualified finishes until G1 is approved for the relevant surface; clearly label experimental outputs.

Prepare idempotent seed/upsert manifests using stable keys and approved metadata. Dry run with creates/updates/no-ops/conflicts; require owner approval for actual data writes. Verify a second run creates no duplicates. Separate data seed, storage import and publication steps; no destructive reset. Scope development fixture writes to an authorized isolated environment.

### A05: integrate both surfaces

Catalogue: category/filter/search, image/thumbnail, details, specifications, eligible 3D viewer and supported finish choices. Studio: same product IDs, assets, thumbnails and finish applicability, selection and insertion into existing design workflow. No independent catalogue or duplicated asset ingestion. Preserve current designs and existing routes. Verify same product and asset revision resolve consistently; private/draft items are not accidentally exposed; thumbnails render without loading 3D for every card; missing/unsupported assets produce clear non-misleading states. Review desktop/mobile customer journey. Measure performance before asserting improvements.

## 5. Material & Finish Lab and shared engine

### M01: factory match and material capabilities

Preserve all 135 official finish identities. Eight starting recipes: CYC-0002 HP BRUSHED NICKEL; 0004 HP GUN METAL; 0012 HP MATT BRASS; 0013 HP GOLD; 0031 HP CIRCLE BRUSHED ANTI COPPER; 0106 WHITE ENAMEL; 0108 RUBBER WHITE; 0109 PEARL WHITE. Remaining 127 are not qualified G1 recipes by virtue of catalogue presence.

Review against traceable real samples/photos under agreed lighting and multiple angles. Keep A/B baseline, reference image, geometry, magnification, orbit, reset and history. Distinguish preview-only lighting/camera/exposure from material parameters. Record accepted material revisions, source references and supported geometry/mapping per finish. Calibrate colour/reflectance, metalness, roughness, conductor F0, dielectric/IOR, anisotropy, directional/circular brush, grain, oxidation/patina, clearcoat and supported coatings. Extend velvet, pearl, glitter, rubber, ceramic, epoxy and factory patterns only with appropriate evidence and capabilities; do not claim unverified physical accuracy.

Validate planar, radial, cylindrical and authored curved mapping, seams, physical units, model-local direction and surface zones. Current sphere grain is experimental; curved brushing/oxidation have fixture limitations. Do not change the original Shank Button geometry/scale silently. Maintain existing optical parity gates; do not tune thresholds to conceal regressions.

### M02: customer customization and consistent rendering

Use a single typed validated pipeline: assignment -> resolved material recipe and capabilities -> Three.js material/texture resources -> surface binding. Reconcile `src/features/editor/lib/materials/`, `finishMaterial.ts`, `shaderPatch.ts`, `EditorModel.tsx`, `useLayerMaterials.ts`, `ProductModelStage.tsx`, and admin finish controls. Reuse existing installed renderer and avoid divergent material implementations across Lab, admin, catalogue, trim detail, carousel, normal editor and static renders. Lighting differences are allowed when intentional; material semantics must agree.

Create a versioned parameter registry with units, ranges, defaults, activation conditions and required mapping capabilities. Platform Admin controls official preset revisions and publication. Customers select an approved official finish as a starting point, then adjust supported material properties directly in the 3D editor with live feedback, preview comparison, reset and undo/redo. Editing appearance creates a **Custom Finish** assignment: remove active official CYC code and retain source provenance/revision only. Camera/lighting/exposure changes do not alter finish identity. Reselecting official finish replaces the custom override with an approved pinned revision. Never mutate official presets through customer edits. Unsupported controls should not pretend to affect the render.

Persist version-safe material assignments for base, parts, branding layers and zones; preserve precedence and existing behaviour. Immutable recipes and model/topology revisions (or equivalent reproducible snapshots) must survive changes to live catalogue records. Preserve legacy drafts and versions; propose a compatibility/migration plan for older designs lacking complete snapshots. Separate factory publication, design review and manufacturing approval. Quotation/export/request summaries must use the same assignment resolver and label custom finishes accurately. New schema or authorization changes need approval before implementation.

## 6. Advanced Designer Studio editing

### E01: stable object selection

Unify object tree and viewport selection for model parts, branding text/logos and surface zones where supported. Use stable, revision-aware object IDs rather than relying solely on mesh array indices. Reconcile existing `useEditorStore.ts`, `EditorViewport.tsx`, `EditorModel.tsx`, `LayersDock.tsx`, `PropertiesPanel.tsx`, `PartsGroup.tsx`, `PartProperties.tsx`, `modelParts.ts` if present, and current tests. Preserve layer order, zone precedence, visibility/isolation, renaming, contextual controls and undo/redo. No loss of existing design data. Do not imply arbitrary parts are editable if geometry cannot support them.

### E02: multi-selection and bulk appearance

Support multi-select in the object tree and synchronized viewport where appropriate, clear selection, select compatible groups, mixed values in properties, copy/apply appearance and batch edits. Define scope across parts, layers and zones based on capabilities. Only change selected eligible objects. Incompatible objects must be explicitly excluded or block the transaction, not silently mutate. One committed bulk edit = one history transaction; undo/redo restores all affected assignments. Save/reload retains the result. Preserve individual edits and order. Test mixed selection, unsupported surfaces, cancel and rollback.

### E03: cross-layer gradient (explicit planned feature)

**Owner direction from original planning:** a custom cross-layer gradient assigns one discrete, uniform material value to each selected layer. It is NOT a continuous texture/shader gradient across one mesh. Official CYC-0115 GRADIENT ENAMEL is a separate factory finish and retains its own identity. Do not conflate the two.

Proposed UI for approval: select two or more eligible layers, choose start and end values/compatible material parameters, select ordering (default proposed layer-tree order; reverse option), preview computed values, then apply or cancel. For a numeric parameter, assign `v_i = v_start + (v_end - v_start) * i/(n-1)` to layer i in the agreed order, i=0..n-1. For colours, use a documented, agreed interpolation space (propose linear-light RGB for the initial engineering preview; owner must confirm visual behaviour). Do not interpolate categorical properties, material families or physical parameters with incompatible semantics. Each selected layer has a uniform resulting assignment; unselected objects are unchanged. Do not create official CYC codes for derived materials; preserve appropriate source provenance. Preview is non-persistent; apply is a single undoable transaction. Persist resolved assignments, order and operation metadata as appropriate for exact replay, not a live link that changes with later edits.

#### E03 extension — multi-parameter material gradient (v1.1)

Support different colours and the same base colour with different tone/lightness, saturation, opacity and compatible continuous material parameters. Proposed additional parameters include roughness, metalness, clearcoat, anisotropy strength, patina, pearl and glitter intensity, subject to the qualified material capability registry. Opacity is a proposed interpretation of the owner's term “capacity”; confirm before implementation. Do not make opaque factory metals transparent unless the selected custom material explicitly supports transparency.

Allow one or more compatible parameters to be configured with independent start/end values and direction, previewed together and applied as one atomic history transaction. Preserve unchanged properties, official preset provenance, stable layer order and resolved version-safe assignments. Reject unsupported combinations explicitly. Tone and saturation transformations require a documented colour space and gamut handling; do not use lighting/exposure as a substitute for material edits. No new official finish codes. The existing discrete cross-layer scope remains unchanged.

Additional acceptance: same-colour tone and saturation gradients; supported opacity gradients; combined roughness and colour gradients; independent parameter reversal; unchanged non-target parameters; capability rejection; preview cancellation; atomic undo/redo and exact save/reload. Parameter availability and interpolation semantics remain subject to engineering and owner acceptance.

Acceptance: 2, 3 and many layers; correct endpoints, deterministic order/reverse, compatible and incompatible selections, mixed existing finishes, cancellation, undo/redo, save/reload, unchanged unrelated objects and official catalogue. Clarify before implementation which fields can interpolate, ordering semantics, colour space, handling of hidden/locked layers and any future gradient within one mesh. Do not silently expand scope beyond discrete cross-layer customization.

## 7. Verification, benefits and governance

At each gate record exact HEAD, working tree, source paths, changed files, decisions, focused tests and actual browser evidence. Reuse valid evidence. Test TypeScript, relevant unit/browser checks and build only as required; renderer checks use controlled repeatable camera/light/geometry and existing acceptance thresholds. Preserve historical appearance, asset access restrictions, role boundaries and publication rules. Use actual product renders rather than substitutes. Final integrated journey: discovery -> product detail -> 3D view -> finish selection -> Studio selection -> customization -> save/reopen -> review. Verify applicable desktop/mobile interactions and cross-module appearance consistency.

Expected business benefits (not measured): more faithful digital representation of factory finishes, greater customer control, clearer design communication, less repetitive imagery preparation, less reliance on preliminary sampling, centralized catalogue management and scalable onboarding. Physical sampling and factory approval remain necessary where applicable.

Maintain a persistent master plan, decision register, progress register, asset manifest, material qualification matrix and acceptance matrix in the existing docs structure (proposed `docs/project/WIN-CYC-MASTER-ENHANCEMENT-PLAN.md`, reconcile rather than duplicate). Keep temporary evidence out of Git unless explicitly approved. No unrelated redesign, destructive reset, database mutation, migrations, security changes, publication, push or deployment without separate authorization. Do not delete unrelated files or Git history. Do not claim full completion based solely on previews.

## 8. First Codex execution instruction

Verify the actual checkout, deployment documentation, existing Build Plan and G1 checkpoints. Carry forward the A01 asset inventory and inspect the additional CMS, brand access, output and RFQ paths in AUD-09–15. Update only project documentation. Stop after P0 with a classified gap matrix, the proposed A02/A02-B contract, acceptance gates and the decisions needed before implementation.

## 9. Consolidated pre-implementation audit (v1.3)

Execute P0 and the following targeted read-only audit before A02. Audit IDs are reporting labels, not new implementation gates. Documentation writes only; preserve existing dirty worktree and do not stage or commit.

| ID | Audit | Required evidence |
|---|---|---|
| AUD-01 | Baseline and checkpoints | Branch, HEAD, tracking ref, dirty files, preview, deployment target, G1 gate evidence and unresolved concurrent changes |
| AUD-02 | Product and asset architecture | Catalogue/Studio data paths, schema and storage references, asset hashes, duplicate and metadata gaps |
| AUD-03 | Material engine | Parameter-to-renderer wiring, units, capability matrix, mapping limitations, experimental versus qualified recipes |
| AUD-04 | Rendering parity | Resolver and renderer call sites across Lab, admin, catalogue, Studio and static imagery |
| AUD-05 | Editor | Stable identities, selection, layer order, history transactions, compatibility and reuse gaps |
| AUD-06 | Persistence | Draft/version payloads, revision pinning, legacy replay, export and authorization boundaries |
| AUD-07 | Static imagery | Existing rendering/export reuse, deterministic render manifest and cache strategy |
| AUD-08 | Security and performance | RLS/storage/publication boundaries, resource disposal, representative performance evidence and gaps |
| AUD-09 | CMS product management | Library assignment, brand validation, lifecycle and independent visibility |
| AUD-10 | Brand access | Role and capability matrix across database, APIs, storage and shared design boundaries |
| AUD-11 | Artwork output | Candidate format fidelity, ownership, scope and export authorization |
| AUD-12 | Customer RFQ | Discovery through approved submission, history and clarification |
| AUD-13 | Sales RFQ | Queue and assignment, pinned artwork, technical review and quotation |
| AUD-14 | Communications | Customer-visible and internal history, notifications and delivery events |
| AUD-15 | Design/RFQ integrity | Immutable submitted inputs, formal amendments, retention and reproduction |

For every finding record source path/symbol, evidence, current status (verified complete / partial / missing / blocked / not verified), reuse recommendation, dependency, risk and next gate. Do not claim PASS for unexecuted checks. Reuse existing valid evidence and run only necessary non-mutating checks. Do not access production or expose secrets. If a check requires mutation or unavailable credentials, mark blocked and explain.

## 10. Codex execution and acceptance protocol

P0 covers AUD-01–15 and the A02/A02-B architecture proposals. Do not implement A02 or subsequent gates. Identify owner decisions for schema/RLS, storage, publication, revision semantics, gradient colour space, eligible parameters and layer ordering. Confirm whether capacity means opacity. No new feature implementation until owner approval.

After approval, execute one bounded gate at a time in the order in section 3, reusing existing qualified work. Maintain the master plan, progress and decision registers, asset manifest, material capability/qualification matrix and acceptance matrix in existing documentation locations. Each gate must specify scope, exclusions, dependencies, tests and acceptance evidence before work. Stop on security/schema/architecture ambiguity rather than improvising. Preserve existing working changes; no reset, migration, data import, publication, push or deployment without separate authorization.

At every stop report PASS/FAIL/BLOCKED, exact baseline, changed files, tests and evidence, remaining gaps, owner decisions and exact next action. Distinguish engineering qualification from owner/factory visual approval. Keep temporary screenshots outside Git. Use fresh sessions at major subsystem boundaries with concise handoffs, not repeated whole-repository audits.

Final Q01 acceptance requires end-to-end catalogue-to-Studio flow, canonical identity parity, actual model renders, official/custom finish separation, supported parameter wiring, deterministic gradient endpoints and ordering, atomic undo/redo, save/reopen and historical replay, access boundaries, responsive browser checks and measured performance. Record any unsupported or deferred capability explicitly. No blanket completion claim.

## 11. Current implementation and gap matrix

P0 result is **PASS for the read-only audit**. **A02/A02-B implementation is gated** by the decisions in §§17 and 24. The matrix continues in §§18–22 for the v1.3 scope. The A01 inventory and reuse assessment below cover the repository, local catalogue/storage and available source fixtures. The owner's full asset library and hosted deployment were outside the evidence boundary.

**Classification.** `VERIFIED_COMPLETE` applies to the stated, bounded requirement. `PARTIALLY_IMPLEMENTED` means a usable implementation exists with a specific remaining gap. `NOT_IMPLEMENTED` means the required application path is absent from inspected source. `BLOCKED` means cited inputs, policy or authorization are required. `NOT_VERIFIED` marks a claim that still needs runtime or operational evidence. P0 coverage and feature qualification are separate.

| Requirement | Status | Source and evidence | Reuse, remaining gap, dependency and next gate |
| --- | --- | --- | --- |
| P0 and A01 evidence reconciliation | VERIFIED_COMPLETE | AUD-01–15 below, local SQL in read-only transactions, anonymous model hashes and prior checked evidence | Carry this baseline forward at A02. Cloud deployment and assets outside the inspected set remain outside qualification. |
| A01 catalogue taxonomy and factory identity inventory | VERIFIED_COMPLETE | `useCatalogueTaxonomy.ts`, `20260903130000_catalogue_schema_m1.sql`, `wincyc-finish-taxonomy.md`. Local counts match the evidence pack | Reuse existing mappings and official CYC codes. Any taxonomy extension needs the A03 metadata review. |
| A02 shared product/SKU/category/image and finish records | PARTIALLY_IMPLEMENTED | `Products.tsx`, `DesignerStudioTrimLibrary.tsx`, `useProducts.ts`, `useProduct.ts`, `useFinishOptions.ts`. Both list surfaces use the same catalogue data | Preserve IDs and current read paths. A02 to settle common eligibility, canonical thumbnail precedence and shared model revision resolution. |
| A02 immutable asset revisions, reuse, deduplication and referenced-file retention | NOT_IMPLEMENTED | `products.model_storage_path`, `product_model_formats`, `useProductModel.ts`, `ProductModelFormats.tsx`, `buildSnapshot` | Latest paths and alternate associations work. Add revision and dependency contracts after D01–D03. Replacing an existing upload can remove the object needed by historical versions. |
| A03 import support and local sample checks | VERIFIED_COMPLETE | `localModelPreview.ts`, `catalogueModel.ts`, `objBounds.ts`, CMS controls, source fixtures and local browser evidence | Supports GLB, STL, OBJ and one-MTL bundles with textures. This verification covers the supported sample paths. Rendering or compatibility of every asset remains unverified. |
| A03 onboarding manifest, rights, scale, orientation, mapping and SKU/finish applicability | PARTIALLY_IMPLEMENTED | CMS scale confirmation and bounds fields, §12 inventory | Preserve existing sizes. Intake of any unconfirmed asset requires original rights, true units, reference measurements and commercial mapping (D04). Missing MO09 OBJ texture blocks qualification of that complete bundle. |
| A04 deterministic images from actual geometry | NOT_IMPLEMENTED | Existing capture harnesses, product image hooks and separate generative function listed in AUD-07 | Reuse renderer capture tooling and existing image UI. Add revision-based run manifests, approved shots, staging and individual failures after A02 and image approval D05. |
| A04 idempotent product/image seed and protected publish flow for new assets | PARTIALLY_IMPLEMENTED | Existing migrations, CMS catalogue import, `scripts/e2e-local/scenarios/seed-publish.mjs` and `ProductImagesEditor.tsx` | Reuse existing data adapters. Geometry/image manifest dry-run, no-op second pass, photo protection, and independent approvals for upload/link/publication remain outstanding. |
| A05 catalogue listing, filtering, detail and thumbnail rendering | VERIFIED_COMPLETE | `Products.tsx`, `ProductDetail.tsx`, `resolveProductImage.ts`, prior `public-taxonomy` and `product-3d-badge` scenarios | Reuse current product detail, filters and static cards. Verified existing functionality does not qualify the future revision-based flow. |
| A05 common buyer eligibility, format/reference parity and catalogue-to-Studio journey | PARTIALLY_IMPLEMENTED | Shared route/`ProductDetail`, trim listing `visibility` filter, `model3DState`, `useProductPreview` | Listing eligibility, preview fallback, Finish availability and exact same linked revision need a common resolver and role tests. Preserve existing routes and verify the full desktop/mobile journey at A05 and Q01. |
| A05 asset-ready catalogue coverage across the wider range | BLOCKED | Three public model-linked products locally, one confirmed alternate, two public products with `product_images` rows | D04 must approve the onboarding set and D05 the image outputs. Product3D tests and decoded previews do not make other products ready. |
| M01 G1 development fixture, material controls and technical checkpoints | VERIFIED_COMPLETE | G1 calibration record and R5B-R01 visual evidence, boundaries in §13 | Keep A/B, reference upload, geometry, orbit, macro, history and fixed comparison settings. Requalify only touched paths. |
| M01 factory visual match for eight experimental recipes | BLOCKED | Reference chart, existing controlled renders, G1 report | Reference swatch hexes are approximations. D06 requires physical references, supported surface list and signed visual acceptance. The other 127 codes are chart entries. |
| M01 general authored curved mapping and per-zone material binding | NOT_IMPLEMENTED | Planar `surfaceFrame`, axial cylinder fixture, isotropic volume fixture and legacy zone shader are present | Use explicit per-surface capability data and geometry/UV frame contracts. Preserve original Shank Button scale. Gate M01 before real curved brushing or oxidation claims. |
| M02 shared engine across Lab, catalogue, CMS, editor and static imagery | PARTIALLY_IMPLEMENTED | `materials/compileMaterial.ts` and the `finishMaterial.ts` family, §14 | Keep legacy adapter while qualifying one resolver. Explicitly distinguish source materials, override materials, and intentionally different lighting. |
| M02 customer controls and standard/custom identity | PARTIALLY_IMPLEMENTED | Lab `materialAssignmentSchema` and `applyCustom`, editor colour picker and `LayerAppearance` | Lab can apply custom recipes and retain source preset ID. Actual editor supports custom colour/layer paint, separate from full material parameters and pinned provenance. Gate capability-driven controls and official preset revision publication under D06–D07. |
| M02 pinned scoped assignments, publication and quote/export parity | NOT_IMPLEMENTED | `DraftRecipe` v3, version snapshot v1, `useLayerMaterials`, quote schema and legacy Composer export | Base/layers/zones use live legacy data. Current parts do not carry their own material recipes. Keep approval, catalogue publication and manufacturing authorization distinct. Depend on D01–D03, D07–D08 and M02. |
| E01 individual parts, viewport picking, Layers/Properties and history | VERIFIED_COMPLETE | `EditorModel.tsx`, `modelParts.ts`, `PartsGroup.tsx`, `PropertiesPanel.tsx`, actual saved MO06 verification | Preserve selection, names, visibility/isolate and original face/group compatibility. Scope is individual current-revision editing. |
| E01 stable revision-aware IDs and full object selection parity | PARTIALLY_IMPLEMENTED | `useEditorStore.ts` one selection, UUID layers/zones, numeric part IDs, source-face zones | Propose refs and compatibility mapping in §15. Verify layer order and repeatable part/subset mapping on parser, source and format change. Direct zone picking and design-safe remapping remain to qualify. |
| E02 mixed selection, bulk edits and appearance copy | NOT_IMPLEMENTED | Single `selection`, single-target `updateLayer`/`updateZone`, whole-recipe history primitives | Reuse transactional history. Define mixed values, eligible targets, copy rules and reject/exclusion policy. D07–D09 plus E01 precede E02. |
| E03 discrete multi-parameter gradient with exact replay | NOT_IMPLEMENTED | G1 `colour.ts` utilities and editor history are reusable, `CYC-0115` already exists as a factory code | D09–D10 must settle order, hidden/locked handling, interpolation space, parameter families, opacity and provenance. Preview/apply/cancel and atomic history at E03. |
| Q01 integrated identity, appearance, history, access and performance | NOT_VERIFIED | Existing component, GPU, browser and RLS evidence is partial for the future system | Run real local/staging catalogue-to-Studio and replay steps by approved roles, responsive range and representative asset size after upstream gates. Production state and owner acceptance remain open. |

## 12. AUD-02 — Product and asset architecture

### Existing read and write paths

- Public catalogue and Trim Library already share `src/features/products/hooks/useProducts.ts` and `useCatalogueTaxonomy.ts`. The former filters active rows and public visibility where applicable, then delegates access to database policies. `src/pages/DesignerStudioTrimLibrary.tsx` adds brand-aware filters and family features. It does not impose a universal Studio-ready model filter. `src/App.tsx` routes the Studio product detail to the same `src/pages/ProductDetail.tsx` as the catalogue.
- `src/features/products/hooks/useProduct.ts` reads the product and its image rows. `src/features/editor/hooks/useEditorProduct.ts` reads the same product using a narrower editor projection. `useFinishOptions.ts` resolves product-linked finishes for the editor. `src/components/product/useProductPreview.ts` also uses these hooks and `useProductModelFormats.ts` for the carousel/trim detail preview. `src/features/products/utils/model3d.ts` uses a confirmed scale and storage path for editor readiness. The public viewer also handles older `model_url` links and can show a model before that editor readiness condition is met.
- Product and taxonomy joins are defined in `supabase/migrations/20260903130000_catalogue_schema_m1.sql`. Model size, raw bounds, branding and confirmation state are on the product in `20260918110000_phase4a_model_scale.sql`. `20260918120000_product_model_formats.sql` uses one alternate row per product and format with a link to the current primary path and a separate scale factor. `src/features/admin/hooks/useProductModel.ts` and `src/components/admin/product-editor/ProductModelFormats.tsx` validate, measure and upload each model to a new scoped object key. On successful replacement they remove the prior storage object. That falls short of retention for named versions and cross-product asset reuse.
- `src/features/editor/lib/catalogueModel.ts` resolves static OBJ, STL, GLB and OBJ-with-MTL ZIP bundles. GLB meshes are flattened while keeping their matrices and material references. Animated/skinned/morph GLB is rejected by this catalogue path. `src/features/editor/lib/localModelPreview.ts` checks STL triangle length, verifies GLB magic, and resolves referenced MTL textures from supplied files. `src/lib/productModelEndpoint.ts` supplies bounded byte-range loading via a same-origin Vite proxy for local public assets. Hosted loading still uses the ordinary asset URL.

### Asset inventory and duplicate groups

Scope is eight tracked `public/models/` entries and five objects in the local `product-models` bucket. Anonymous streaming reads returned HTTP 200 for all five bucket objects. SHA-256 was computed over bytes without writing a download. There are **13 file entries and 11 unique payloads**, with 7 distinct OBJ, 2 STL and 2 GLB. The source intake below is tracked separately.

| Files or local bucket role | Count | Bytes per payload | SHA-256 |
| --- | ---: | ---: | --- |
| `public/models/Polo_Button_10.8.obj`, `public/models/Polo_Button_10.8-2.obj`, unlinked local object `models/b03f3dc7-830c-45b9-8f67-d133e0b1463a/1791562451212.obj` | 3 | 3,677,738 | `29f69b252eaab3906a626b80447bacea70176deb3b3a71b5b913b0d699445880` |
| `public/models/button-4hole.obj` | 1 | 22,434 | `ebc32e481332fb30220ab1c52fd1f98aabd534fc7851b2434a704d98da0dc7c0` |
| `public/models/cord-stopper.obj` | 1 | 15,134 | `ea3611edc473ab16684438d7aa2893f4d06b5b5e13953189c44ac69bc03f3d32` |
| `public/models/d-ring-buckle.obj` | 1 | 28,571 | `ed78c50f8c9b6c006cdabaeb89e5adbbfd14921d063c4469350dc7a8b6311010` |
| `public/models/eyelet-grommet.obj` | 1 | 13,609 | `b7212752d49f03f405e309e3e477d54bb6079b055a5d1cde0c6115c4f32a48bc` |
| `public/models/metal-badge.obj` | 1 | 7,058 | `8a65f8944b86afc78a77750606a2f66fc32ab280ff97be4bfdbcac4393e9c4fa` |
| `public/models/snap-button.obj` | 1 | 25,622 | `4dda12b327fae7cb58a8d6c50a202f6dfa3c0c0dd94c494fdc1749f1f9f92f93` |
| Shank Button primary `models/f47cce4e-c3b9-4ec9-a4ba-4360e9d75760/844d4117-6a9d-4856-a015-bc058bb5ca9f.stl` | 1 | 611,984 | `0622d92aca0631ada67a4450bcac375cba065f37a8829b7905d70cf91ddc4526` |
| MO06 primary `models/0bd3d8e1-65a8-47f5-b6e0-3a6691922530/6ea3a6dd-e610-427e-aa79-f167e44b94b0.glb` | 1 | 15,880,676 | `08dd6ac25bed3f7a442f18da18b629a700acfc6e868a2989abaebdbb45fa0252` |
| MO09 primary `models/f83d8e95-2b12-4fe7-a22b-3c8481646c79/03bfb620-c2e6-4747-91bb-e4600e1ba781.glb` | 1 | 3,497,776 | `3c94e008dc9018657eb2fa54d04e9bb4ad06aa48414515f688f0fe2e9627e70e` |
| MO09 alternate `models/f83d8e95-2b12-4fe7-a22b-3c8481646c79/5e6cf17d-6746-4f29-940e-c47ceafcab5e.stl` | 1 | 1,474,484 | `37e96e0006734d94ccf7d44cc9e64371519f9248a857ae786b28af2977fbaced` |

A mirrored copy of the Polo OBJ at `scripts/e2e-local/fixtures/Polo_Button_10.8.obj` is a test fixture outside the above count. Current public references include `src/components/designer-studio/StudioHero3D.tsx` and `src/components/production/ObjGallery.tsx`. Check all historical references before consolidating aliases. Byte identity is evidence about the payload, and each SKU or asset association keeps its own business identity.

| Intake or registered sample | Verified metadata and current limits | Owner data or dependency |
| --- | --- | --- |
| 20 mm Shank Button | Original supplied STL matches registered hash. 12,238 triangles, 19 connected components in the editor. Confirmed factor 1 mm/raw unit. Its total Y extent is 45.956 mm across separated components. Existing catalogue label is 20 mm | Confirm intended 20 mm feature, the two separated assemblies and desired display datum. Keep original scale, topology and label until approved. |
| MO06 GLB | Supplied bytes match registered primary. Current stored factor 999.98743094628. Raw XYZ extents about 0.016655/0.005061/0.022650. Browser verified 150,063 triangles and 11,029 selectable primitives, including saved design reload/isolation | Confirm product specification and rights for any rollout beyond the local sample. No alternate is registered. |
| MO09 GLB and STL | Supplied GLB matches registered primary. Factor 1000.1017695771279, raw XYZ extents about 0.034087/0.002822/0.025095. GLB browser evidence covers 29,488 triangles and 2,200 primitives. The registered STL alternate links to the current primary and has factor 1.00010177963276 | Confirm acceptable alternate appearance and equivalence by reviewed reference measurements. Matching bounds alone cannot establish equivalent finish zones. |
| MO06 OBJ + MTL | OBJ SHA-256 `8e69fa6a538d8695baead89d159735dfad00c804ffb8f88eb437f25983ba8566`. MTL SHA-256 `5980f9ee0da04626209c972e25af6b713ce9a2dfccae9d9cd1fa3aeaec936992`. Two material regions verified in isolated test | Source fixtures only. Confirm applicable scale and SKU before adding an alternate. |
| MO09 OBJ + MTL | OBJ SHA-256 `665308af2669528876cb68c469961992fa75c1003a6336042c06736c27701caa`. MTL SHA-256 `ea2511f98c974444a17a28fd5192d23bb42d6893fb73f92f0044c3dcafd224f9`. Three material regions verified using an embedded GLB normal image as a test substitute | Supply the original `bump_cross_hatch.png` and confirm its usage. Native bundle appearance is blocked until the dependency is available. |
| F16743(PH51772) STL | Original SHA-256 `22654909741be6ff0e5d90bd21348eaf0f5c2ac476ff04ded448a7cd1b85c50`. Header calls for 23,234,534 bytes, actual file is 23,226,784 bytes. A separate pre-existing preview-repair file passes header length and has distinct SHA-256 `7e9141b9908437c7902624cda69278bf707ab7d014ff0a3b6b96402dcf734361` | Keep both originals. Owner supplies a valid export and product, rights, dimensions, finish applicability and taxonomy. Header-length success alone does not qualify a repair. |
| Remaining repository OBJ samples | Example fixtures with distinct hashes or existing duplicate group. Local render evidence is available in the report pack for representative models | Confirm provenance, manufacturable part mapping, physical metadata, usage and product links before onboarding. Do not infer commercial data from filenames. |

### Proposed A02 contract

1. Use the existing product ID as canonical SKU identity. Preserve slugs, variants, taxonomy joins, image joins, applicable finishes and routes. Expose a shared buyer projection for Catalogue and Trim Library. Readiness should separately express listing visibility, viewer eligibility and Studio editing eligibility.
2. Define immutable asset revision IDs with a hash of raw or packaged bytes, typed format and dependency manifests, storage key, units and authoring frame, measured bounds, compatibility/validation state and rights. Keep imported-file provenance separate from geometry-based guesses. Byte ledger deduplication should be scoped to compatible access and retention domains. Keep separate product-to-revision and variant associations holding scale reference, orientation, role and current primary/alternate compatibility.
3. Put stable semantic object IDs and topology/version identifiers in qualified revision metadata. Preserve legacy index and global face aliases for that same revision. Require explicit remap evidence between revisions or formats. Expose fallback or read-only behavior for unmapped historical data. Pin image manifests and design versions to resolved revisions. Current catalogue URLs remain lookup paths during compatibility rollout.
4. Separate staged/private candidate bytes from approved public distribution. Validate bytes and dependencies before linking, confirm model scale before enabling Studio editing, and require explicit publication. Use a reversible dry-run for any migration or backfill. Keep previous assets retained when any version, product or output references them, and exclude export consumers from garbage collection until references are known.
5. Propose changes to existing tables or narrow new revision/link relations only after D01–D03. A shared adapter and read contract may come first. A02 review must specify transactional update order, retries, rollback, RLS and alternate/legacy behavior. No schema form is approved by this audit.

## 13. AUD-03 — Material parameter and mapping capability

The status below is scoped to the installed Three.js r162 development path. Engineering qualification and a physically accepted material are separate. Registry ranges come from `src/features/editor/lib/materials/recipe.ts` and bindings from `compileMaterial.ts`. Surface gating comes from `surfaceFrame.ts`, `curvedFixture.ts`, `pages/CalibrationViewport.tsx` and `pages/MaterialCalibration.tsx`.

| Parameter or capability | Implemented binding and units | Status and limit |
| --- | --- | --- |
| Base/tint sRGB hex, linear conductor F0, material tone | `colour.ts` converts sRGB to linear. Optional exact three-channel F0 in [0,1] is multiplied by tint. `tone` −1…1 adjusts OKLab L with gamut mapping. | VERIFIED_COMPLETE in G1 fixtures. F0 is renderer input/readback, not an exposed arbitrary numeric edit. Legacy uses separately derived finish values. |
| Metalness, roughness | Native physical material. Metalness 0…1, roughness 0.053…1. | VERIFIED_COMPLETE in G1 fixtures. Customer direct PBR edits and official approval remain pending. |
| Dielectric IOR and clearcoat | Native IOR 1…2.333, default 1.5, active on dielectric path. Clearcoat 0…1, coat roughness 0.053…1, gated by coat amount. | VERIFIED_COMPLETE as G1 bindings. Supported production defaults and per-finish physical ranges are unqualified. |
| Linear/circular brushing and anisotropy | `brushMode` off/linear/circular. Angle 0…360°, strength 0…1, brush origin ±1,000 mm in two axes, pitch 0.005…2 mm, depth 0…0.1 mm peak-to-valley. Physical distance and screen derivatives feed tangent perturbation and anisotropic direction. | PARTIALLY_IMPLEMENTED across geometry. Planar and radial qualify on the intended fixtures. Open cylinder forces axial linear grooves and effective whole-period pitch. Sphere and ordinary curved product surfaces have no directional brushing. |
| Grain and seed | Grain size 0.005…2 mm, strength 0…1 and integer seed 0…4,294,967,295. Deterministic two-channel textures shared by seed. Sphere samples three projections in product-local XYZ. | PARTIALLY_IMPLEMENTED. Controlled macro response and filtering were measured. The visible brass macro lattice remains a calibration limitation. Cylinder and product fallback do not implement this grain path. |
| Oxidation/patina | Secondary hex, coverage/spread 0…1, origin ±1,000 mm, uniform/edge enum. Compiler blends the planar oxide approximation with conductor response. | PARTIALLY_IMPLEMENTED. Planar field and origins supported. Cylinder and sphere disable oxidation in the fixture path. Production legacy antique effects depend on occlusion instead. |
| Pearl/film | Native dielectric iridescence input, amount 0…1 default 0, film IOR 1…2.333 default 1.3, thickness 100…1,000 nm default 250. Film controls activate with positive dielectric pearl. | PARTIALLY_IMPLEMENTED for the target finish. Renderer response verified. Thickness distribution, flakes and approved pearl character remain open. |
| Rubber and matt finishes | Existing dielectric/metalness, roughness, native BRDF and texture approximation through the same recipe. | PARTIALLY_IMPLEMENTED. Independent physical material behavior, factory appearance and representative product-scale microtexture remain unqualified. |
| Velvet, glitter, ceramic, epoxy and factory patterns as qualified capabilities | Factory taxonomy includes finish classifications and visual approximation paths. There is no dedicated validated G1 binding for all of these effects. | NOT_IMPLEMENTED as qualified parameter families. Require reference samples, capability definitions and measurement criteria. |
| Opacity and saturation as customer parameters | No persisted optical opacity or saturation field in the G1 recipe or editor's customer assignment. | NOT_IMPLEMENTED. Owner must first resolve “capacity” and approve transparent/custom scopes and interpolation semantics. Never make official opaque metal transparent implicitly. |
| Preview-only lighting/camera, macro and exposure | `renderSettings.ts` defines exposure 0.92, Neutral tone mapping and sRGB output. Lab provides orbit, zoom, A/B, reference image and selectable studio/inspection mode. Recipe identity stays separate. | PARTIALLY_IMPLEMENTED for the full programme. Exposure is a documented fixed renderer setting in the current workspace. Any future exposure control must remain preview-only. |
| Material assignment and capability metadata | Validated version-1 standard schema carries finish ID and CYC code. `applyCustom` creates custom data with source preset ID and no active CYC code. Numeric registry defines allowed ranges and conditional visibility. | PARTIALLY_IMPLEMENTED. Needs revision keys, defaults and geometry-specific capability gating. Existing activation reads recipe only, while the fixture can override angle/brush mode or disable grain/oxide. Do not surface unsupported controls in future customer editing. |

**Factory identity check.** Local catalogue contains all 135 codes CYC-0001–0135 and 135 approximate hex references. Eight G1 editable trials are CYC-0002, 0004, 0012, 0013, 0031, 0106, 0108 and 0109 in `representativePresets.ts`. Three public official finishes are linked to the Shank Button in local data. No photo swatch URLs were present. Existing chart mapping and names in `wincyc-finish-taxonomy.md` and `calibrationCatalogue.ts` remain authoritative for identity. CYC-0115 remains the independent factory GRADIENT ENAMEL code. None of the eight trials has a signed physical match recorded here.

## 14. AUD-04 and AUD-07 — Rendering consistency and static imagery

| Surface | Source and current behavior | Status and next use |
| --- | --- | --- |
| Material & Finish Lab | `CalibrationViewport.tsx` uses G1 `compileMaterial` for supported surfaces, retained copper legacy comparison and a development editor bridge. `ProceduralStudio.tsx` builds PMREM. `renderSettings.ts` supplies Neutral/sRGB/exposure 0.92. | VERIFIED_COMPLETE for the bounded engineering fixtures. Preserve exact planar comparisons, reference capture settings and known fallback. |
| Standard 3D editor | `EditorViewport.tsx` and `EditorModel.tsx` use `finishMaterial`/`colourMaterial`, zone shader patches, optional source materials and antique occlusion worker. `useLayerMaterials.ts` resolves layer-local live finishes or fixed custom paint and disposes shared instances. | PARTIALLY_IMPLEMENTED for common physical appearance. Production cannot assume G1 material semantics and mapped surfaces. Preserve existing default semantics in a resolver adapter. |
| Public catalogue detail/carousel and Studio trim detail | Both use `ProductDetail.tsx` and `ProductModelStage.tsx`. They load the same asset format paths with a common loader, name finish source, use a lighter legacy renderer path, disable two-tone, and can override roughness using `PREVIEW_FINISHES` in `useProductPreview.ts`. | PARTIALLY_IMPLEMENTED. Same viewer component is useful. Existing preview roughness/source material/fallback behavior can differ from a Studio design. Document intentional lighting differences and avoid assigning finish labels to approximations. |
| Admin model review and finish management | `ProductModelPreview.tsx` reviews geometry, scale and source material through the catalogue loader. `src/pages/admin/AdminFinishes.tsx`, `src/components/admin/finish/FinishEditDialog.tsx` and `src/features/admin/hooks/useFinishMutations.ts` manage legacy finish rows. | PARTIALLY_IMPLEMENTED. These are valuable inputs for ownership, provenance and approval UX. No common G1-qualified admin product-scene compiler and immutable preset publication workflow is verified. |
| Static geometry capture | `scripts/e2e-local/calibrate/g1-*.mjs`, `scenarios/render-calibration.mjs` and `lib/appearance.mjs` provide browser framebuffer/screenshot tooling and fixed views. The report pack contains renders and contact sheets. | PARTIALLY_IMPLEMENTED. Reuse measurement and capture, with an approved batch runner and manifest before images become catalogue assets. |
| Current image pipeline and export | `useProductImages.ts`, `ProductImagesEditor.tsx`, `resolveProductImage.ts` support photography, derivatives and honest placeholders. `generate-product-images/index.ts` produces AI images and writes primary/thumb objects, not controlled model-derived renders. `src/features/designer/pages/ComposerPage.tsx` exports the separate legacy 2D composition. | PARTIALLY_IMPLEMENTED for image consumption and existing 2D output. Deterministic 3D product image generation, immutable derived asset keys and qualified 3D quote/export resolver are NOT_IMPLEMENTED. Hold generation integration until D05 and D11. |

**Proposed resolver and render manifest.** Resolve a pinned base assignment plus object, layer or zone overrides, the model revision and surface capability into one versioned material payload. Use an explicit legacy adapter while migrating the Lab, editor, customer previews, Admin and offline capture. Keep authored source-material viewing a distinct mode. Test equal material inputs with controlled lighting before comparing storefront presentation to the editor.

An approved capture should record asset and dependency hashes, product/variant/revision, effective physical scale/orientation, material and mapping revisions, compiler/Three.js versions, scene profile, camera pose/FOV, lighting, tone/exposure, framing, DPR/resolution, background and encoder. Include output type and cache fingerprint, resolved SHA-256, per-file status and reviewer. Hash a canonical ordered manifest for the cache key, skip previously accepted matching outputs, and stage front/perspective/thumbnail derivatives before linking. Use existing image order and approved photos. Dry-run manifests show create/update/no-op/conflict and verify that a second run is a no-op. Upload, catalogue link and publication remain separate actions.

## 15. AUD-05 and AUD-06 — Editor, history and persistence

| Area | Evidence and current behavior | Reuse and remaining gate |
| --- | --- | --- |
| Object model and picking | `src/features/editor/store/useEditorStore.ts` holds one selected branding layer, zone or part. `src/features/editor/components/EditorModel.tsx` and the workspace Parts UI route viewport and panel selection to the same state. Branding layers and zones already have IDs. Imported part display names, visibility and isolation depend on source-group/part indices. | Keep the renderer and panel selection plumbing. E01 needs typed references with stable object IDs scoped to model revisions, ordered display refs and old index aliases. Verify direct viewport targeting, right-panel selection, hidden and locked state and reopen. |
| Imported parts and zones | `src/features/editor/lib/modelParts.ts` splits disconnected STL components after vertex welding, respects OBJ material runs and GLB primitives, and carries source group/global face indices for existing recipes. `src/features/editor/lib/zones.ts` handles plane, group and face-run masks. Later zones win where masks overlap. | STL detects topology and its output still needs product qualification. File formats can decompose the same geometry differently. Surface definitions must pin their revision. Require explicit equivalence maps for alternative-format editing. Retain source selections and reject ambiguous remaps. |
| Transactions and selection history | `src/features/editor/lib/recipeHistory.ts` bounds history at 50. The editor store's begin/end drag boundaries coalesce slider changes. The Lab has separate `src/features/editor/pages/calibrationHistory.ts` transaction state. | E02/E03 should use one underlying recipe transaction for a validated set of targets, including preview, cancellation and rollback. Keep transient camera and selection state separate. Persist all selected assignments as one logical edit. |
| Draft and authoring compatibility | `src/features/editor/lib/recipe.ts` normalizes v1/v2 into v3. Current recipes reference variant/finish and branding inputs, local appearance overrides, hidden groups and zone selectors. `src/features/editor/hooks/useAutosaveDraft.ts` debounces, guards hydration, pauses drags and flushes local edits. `anonymousDraft.ts` and `EditorNewPage.tsx` handle anonymous session drafts and claims. | Preserve legacy readers and defaults. No optimistic revision precondition was identified in autosave. Define multi-tab conflict handling with the next persistence design. Store approved material revisions and exact custom values independently of mutable catalogue defaults. |
| Named versions and replay | `src/features/editor/hooks/useDesignVersions.ts` inserts named versions and updates the design pointer in a separate operation. `workspace/VersionsSection.tsx` restores the recipe into the live workspace as an undoable action. The v1 snapshot includes product/variant, finish and geometry fields with a null model SHA-256. It does not pin alternate bytes, mapping/dependency revisions, or assignments per layer and zone. | Keep named versions and schema readers. D03 must settle historical pinning, retention, pointer rollback and a degraded-mode contract for older designs. Verify restore before and after catalogue changes and after file replacement. Exact historical appearance is NOT_VERIFIED. |
| Export, shares and quotes | The new Studio has `designs`, `design_versions`, `design_assets`, share and quote structures. The legacy `src/features/designer/pages/ComposerPage.tsx` and `useDesignExports.ts` use `design_sessions`, `design_layers` and `design_exports` for separate 2D outputs. | Keep both existing routes legible. Recommend the current 3D version as the common 3D export/quote payload after D08. Manufacturing outputs need immutable input references and access checks. Full 3D persistence/export parity is NOT_VERIFIED. |

For E03, calculate an ordered array of eligible scoped assignments from two explicit endpoints. Persist the resulting uniform value on each selected layer in one undoable operation and keep gradient provenance separately. Model the single-target case and reverse order explicitly. Keep factory `CYC-0115` as an independent factory preset. Do not let camera angle, object area, or mesh UV affect the assigned values. Reuse the colour utilities once D10 chooses the colour space.

## 16. Baseline, security, performance and qualification

### AUD-01 — Checkpoint and verification provenance

The four commits after the pushed G1 checkpoint are `9cfed3b` (part detection), `563e0e9` (viewport error containment), `3d19faf` (same-origin local model delivery), and `a187d85` (bounded byte-range delivery). Preserve all four. The original v1.2 pass started clean. At v1.3 entry its two documentation changes were present, with no staged changes. A separate detached worktree at `/private/tmp/linea-menu-magic-head-triage` was marked prunable and left in place. See §2 for the exact compared refs and environment.

| Verification evidence | Finding and scope |
| --- | --- |
| Git status, remote and `git ls-remote --heads origin dev` | Remote GitHub head and local tracking ref agree. Local dev is four ahead and zero behind. |
| Active Vite endpoints and local Supabase | Local G1 calibration route and saved MO06 editor route returned HTTP 200. These checks establish service/routing availability. |
| G1-R4B-R02 and R5B-R01 checkpoint at `b57a5ca` | [G1 engineering record](../3d-editor/wincyc-g1-calibration.md). The recorded acceptance includes 72 exact planar copper comparisons and controlled eight-angle directional sweeps. This remains technical qualification of the specimens and supported pathways only. |
| G1-R5B-R01 screenshots and measurements | Local evidence ZIP at `/Users/a1234/.codex/visualizations/2026/12/04/wincyc-g1-r5b-r01.cCGx2G/WIN-CYC-G1-R5B-Visual-Evidence.zip`, SHA-256 `8e8a1401e5615ff7e631e37bd07f042698e851a3f85be9d7d48401a1c776ceba`. |
| Subsequent model and editor checks at `a187d85` | Prior run recorded 107 passing unit tests, app TypeScript and production build, with actual saved MO06 reload and 11,029 → 1 → 11,029 part isolation and restoration. Browser evidence is in `/Users/a1234/.codex/visualizations/2026/12/04/mo06-saved-check.JvABZ5/mo06-restored.jpg` and the imported samples record is in `/Users/a1234/.codex/visualizations/2026/12/04/wincyc-detected-parts.tALMsA/browser-verification.json`. |
| P0 primary checks | Read-only local SQL, anonymous product/asset access checks, SHA-256 and model/bundle inventory, code and migration review, and report-pack reconciliation. Prior tests are cited at their own checkpoints. Live production and a new full test suite were outside the audit scope. |

### AUD-08 — Access, retention and performance

| Finding | Status, risk and next gate |
| --- | --- |
| Catalogue row visibility and alternate metadata | **PARTIALLY_IMPLEMENTED.** Read-only local tests returned three public products, zero draft/nonpublic rows, one alternate and three finishes to anonymous users. `product_model_formats` enables RLS. The local `product-models` bucket and its public-read policy permit anonymous object GET independently of product visibility, including the unlinked Polo copy. D02 must choose and verify a boundary for private/staged assets before intake or backfill. |
| Drafts, versions and uploads | **PARTIALLY_IMPLEMENTED.** Local `designs`, `design_versions` and `design_assets` have RLS enabled. Anonymous design/version table reads are denied. The authenticated role has an UPDATE grant on `design_versions` and lacks an UPDATE policy in the inspected local state. The normal-user write denial is inferred from RLS and remains to be verified with approved test roles. `design-uploads` uses private access. The legacy Composer's separate `design-assets` storage is public and must be handled separately from the new relational table. |
| Static image generation trust boundary | **BLOCKED** for reuse. `supabase/config.toml:3–4` disables JWT verification for `generate-product-images`. `supabase/functions/generate-product-images/index.ts:53–105,189–239` accepts parameters and uses a service role to upload and update product imagery, with no caller-role check identified. Hosted state is unknown. The function was not invoked. D11 requires an isolated authorization review before A04 uses any such write path. |
| Material/geometry lifetime | **PARTIALLY_IMPLEMENTED.** `materials/fieldTexture.ts` ref-counts texture leases. `ProceduralStudio.tsx` disposes PMREM resources, `EditorModel.tsx` disposes owned prepared geometry, `useLayerMaterials.ts` disposes generated materials, and `localModelPreview.ts` disposes preview resources and revokes local URLs. Large loader entries and the URL/visibility-specific AO cache in `ambientOcclusion.ts` have no confirmed bounded lifetime in the inspected paths. Profile route changes and repeated imports before changing cache policy. |
| Large asset interaction and responsive budgets | **NOT_VERIFIED** as a programme-wide gate. A saved MO06 model with 11,029 parts is proven usable in its recorded browser run. The local transfer mitigation uses bounded 2 MiB chunks with consistency checks. Hosted latency, mobile steady state and GPU memory headroom still need measurement. D12 sets representative hardware, asset tiers and cold/warm timings for decode, first frame, part picking, camera interaction, draw calls and repeat-open memory. |
| Hosted drift and publication | **NOT_VERIFIED.** [Existing build plan](BUILD_PLAN.md) and [September drift report](STEP1_DRIFT_REPORT_2026-09-30.md) document a separate hosted Supabase and frontend publication path. These are historical evidence. Current service roles, remote storage policy, deployment configuration and live equivalence require separate approved read-only access. |

### Reused AUD-01–08 coverage and core acceptance gates

| Audit | Coverage | Open qualification |
| --- | --- | --- |
| AUD-01 | §2 and §16 baseline and G1 checkpoint provenance | Hosted configuration and factory acceptance |
| AUD-02 | §12 catalogue/Studio joins, model files, storage, deduplication and A02 proposal | Canonical revisions, input rights, scale and publication |
| AUD-03 | §13 parameter-to-renderer bindings, eight presets and mapping | Real factory references and production/curved geometry |
| AUD-04 | §14 renderer/resolver call sites and differences | Scene equivalence with pinned input across consumers |
| AUD-05 | §15 part/layer/zone architecture, selection and history | Stable refs, multi-selection, atomic bulk and gradients |
| AUD-06 | §15 drafts, versions, historical replay and output contracts | Concurrency, immutable replay and quoted/exported 3D |
| AUD-07 | §14 capture tooling, render manifest, image publication plan | Asset staging, photo protection and dry-run idempotency |
| AUD-08 | §16 local access checks, source risks and performance scope | Hosted role checks, private asset isolation and measured budgets |

1. **A02.** Approve the common product/readiness projection and model revision/retention decisions. Specify adapter interfaces, existing-reader compatibility, exact access and rollback cases, and schema alternatives. Validate them before implementation or any migration.
2. **A03–A05.** Validate representative asset provenance, geometry, physical size and dependency manifests. Stage deterministic geometry stills with a second-run no-op and photo protection under approved roles. Then verify the same permitted product and exact selected model revision across catalogue, trim detail and editor from logged-out, buyer, staff and relevant brand contexts.
3. **M01–M02.** Qualify eight controlled samples before applying the framework to the remaining factory identities. Verify common inputs across surfaces, official/custom revision semantics, mapped/fallback behavior and unchanged legacy designs. Keep technical qualification, factory matching and publication approvals separate.
4. **E01–E03.** Establish stable reference and compatibility tests first. Verify atomic edits and keyboard history for mixed selection. Test discrete gradient endpoints, ordering, reverse/cancel and exact save/reopen before expanding the eligible parameter set.
5. **Q01.** Verify the complete identity and renderer journey, payload and export replay, permission boundaries, responsive browsers and measured performance. Record test fixtures, effective scene profile, browser/device, run results and bounded exclusions.

## 17. Owner decision register — D01–D12

| ID | Decision | Recommendation and required gate |
| --- | --- | --- |
| D01 | Canonical product-to-asset linkage, revision ownership and deduplication boundaries | Keep current product IDs. Use explicit immutable model revisions and associations with separate physical evidence. Deduplicate within compatible access/retention boundaries. Decide before A02 schema. |
| D02 | Private staging, public asset distribution, editor readiness and publication authority | Separate these states with explicit access and publication controls. Review existing public URLs and the staged/private storage plan at A02. |
| D03 | Retention and historical replay of primary/alternate models and indexed designs | Pin revisions and resolved hashes for new outputs. Keep legacy aliases and referenced bytes. Offer a documented degraded replay when source evidence cannot be recovered. Decide before A02 writes or cleanup. |
| D04 | Asset rights, owner-approved SKU taxonomy, scale/orientation and format equivalence | Approve the preservation-only A03 preflight contract in §25.1. Resolve the Shank Button's nominal 20 mm datum without changing its source transform; confirm MO06/MO09 product identity, rights, units, primary dimension, variants and finish applicability; provide MO09's original bump texture and a valid F16743 export. Do not claim cross-format equivalence from bounds alone. Required before any model intake, binding or publication. |
| D05 | Product shot set, photo precedence and staged image publication | Approve actual geometry views, provenance and the dry-run/no-op seed process. Preserve existing approved photo order and isolate approval for catalogue links and publication. Required for A04. |
| D06 | Factory reference samples, qualified geometries, comparison and official preset approval | Platform Admin remains owner of official names and codes. Approve reference capture and the eight pilot finishes before widening scope. Factory match remains pending. Required for M01. |
| D07 | Which parameters and geometries can be edited, and override precedence | Author controls against renderer capability declarations. Adopt explicit base/part/zone/layer precedence and show provenance. Custom assignment clears its active official CYC code and keeps source provenance. Required for M02/E02. |
| D08 | Which designs and version inputs govern manufacturing, quotes and export | Recommend the current Studio's immutable 3D versions with one output resolver and retain separate legacy 2D workflow. Decide ownership, replay and retention before M02 integration. |
| D09 | Mixed selection, default order and hidden/locked/incompatible behavior | Recommend visible, unlocked compatible targets in layer-tree order with an explicit reverse control and upfront validation. Confirm whether partial bulk apply is permitted. Required before E02/E03. |
| D10 | Gradient interpolation and meaning of “capacity” | Confirm whether capacity means opacity and where it is supported. The plan's initial candidate is linear-light RGB. Compare to OKLab on approved endpoints before deciding. Record the approved space, compatible parameter families and exact values applied. Required before E03. |
| D11 | Authorize focused security review and remediation for image generation and asset access | Treat the service-role function as a separate approval boundary. Confirm allowed roles, inspect hosted behavior only with authority, and require a passing role matrix before an approved write path is used. Blocks such A03/A04 writes and informs A02 storage. |
| D12 | Supported devices, representative assets and performance budgets | Approve device, model-part and asset-size tiers plus quantifiable load, interaction and memory budgets before Q01. |

**Next action.** See §23 for the joint A02/A02-B decision gate and §24 for decisions added in v1.3.

## 18. AUD-09 — Product libraries, Registry and CMS controls

**Owner-approved contract.** Designer Studio has exactly two logical product libraries. All product assets are WIN-CYC-owned. The Public Library is available to all authorized brand customers. The Brand Library is available only to authorized users of the assigned brand. Super Admin has full access to both. Brand assignment specifies an audience. Both views use the same Registry, immutable model revision and asset architecture. The catalogue and Studio flags are independent. Customization is derived from validated assets, the material engine and supported editing parameters.

| CMS field or requirement | Status | Exact source and reuse | Proposed validation and gate |
| --- | --- | --- | --- |
| Product information and SKU | VERIFIED_COMPLETE for existing CMS | `src/pages/admin/AdminProductEditor.tsx`, `src/features/admin/hooks/useAdminProduct.ts`, `products.item_code` | Reuse record ID and SKU; surface any existing conflicts in migration dry-run. |
| Category and subcategory | VERIFIED_COMPLETE for existing CMS | `AdminProductEditor.tsx`, `product_category_map`, `supabase/migrations/20260903130000_catalogue_schema_m1.sql` | Reuse taxonomy and hierarchy; verify selected subcategory belongs to declared parent. |
| Associated 3D model and revision | PARTIALLY_IMPLEMENTED | `src/components/admin/product-editor/ProductModelEditor.tsx`, `ProductModelFormats.tsx`, `src/features/admin/hooks/useProductModel.ts` and AUD-02 | Preserve supported formats and scale checks. Pin an immutable revision/approved alternate and dependency manifest. |
| Applicable factory finishes | VERIFIED_COMPLETE for current product links | `src/components/admin/product-editor/ColourFinishSection.tsx`, `src/features/editor/hooks/useFinishOptions.ts` | Keep current links and CYC IDs. Qualification and revision pinning remain at M01/M02. |
| Public Library or Brand Library and assigned brand | PARTIALLY_IMPLEMENTED | Existing `products.brand_id` in `20260422182607_d0d7b60f-2b15-4f33-95c0-8335ad14d795.sql`. CMS detects a brand row in `AdminProductEditor.tsx`. The current Trim Library uses a signed-in visibility filter. | Clarify scope explicitly in the CMS, with exactly one eligible assigned brand for Brand Library and no assigned brand for Public Library. Apply server-side constraints and role checks on reassignment. Replace ownership wording for library products. |
| Show in Product Catalogue | PARTIALLY_IMPLEMENTED | `is_public` in `AdminProductEditor.tsx`, `src/features/products/hooks/useProducts.ts` and product RLS | Express listing intent independently. Enforce publication, audience and public derivative rules separately. |
| Include in 3D Trim Library | NOT_IMPLEMENTED as an independent control | `src/pages/DesignerStudioTrimLibrary.tsx`, `src/features/products/utils/model3d.ts` | Add one independent inclusion control. Both direct product routes and lists must enforce published status, audience membership, inclusion and validated revision. |
| Draft, Published and Archived | PARTIALLY_IMPLEMENTED against v1.3 | `AdminProductEditor.tsx` maps published to `active`, and publish currently sets `is_public=true`; archive clears it | Reuse lifecycle concepts. Separate publish/unpublish/archive from both surface flags. Decide how saved versions and existing links behave on archive. |
| Capability-driven editing | PARTIALLY_IMPLEMENTED | `model3d.ts`, catalogue import checks in §12, registry in §13 | Derive readiness and control availability by revision, mapping, finish and surface; no independent 3D customization toggle. |

**Proposed read contract.** Apply a shared server-enforced product audience rule first, then the route-specific publication and surface rule. Return catalogue cards with authorized derivatives. Return Studio candidates only when the selected product revision is valid for Studio. Resolve assets for direct detail links, exports, and RFQs through the same verified relationship and permission checks. Recommend dealing with restricted catalogue visibility for Brand Library products through an authenticated scoped listing if approved under D13. The catalogue flag alone grants no anonymous visibility. Keep existing CMS navigation, editing and SKU vocabulary. Preserve the historical snapshot when a product moves between libraries or archives, with separate permissions for viewing history and starting a new design.

## 19. AUD-10 — Brand access and isolation

| Protected surface | Current implementation and status | Recommended access contract to qualify |
| --- | --- | --- |
| Product records, taxonomy links and model metadata | PARTIALLY_IMPLEMENTED. Product RLS already uses membership in `supabase/migrations/20260903120000_catalogue_rls_hardening.sql`. Its assigned-brand branch does not require `active`. The UI applies active filtering. Alternate-format reads derive from parent access in `20260918120000_product_model_formats.sql`. | Public Library requires authorized customer access in Studio, Brand Library requires membership in the assigned brand. Reserve anonymous catalogue listings for eligible approved public rows. Staff preview separate from customer read paths. |
| Product images, thumbnails, models and brand assets | PARTIALLY_IMPLEMENTED with a release blocker. Image rows have parent RLS. Local `product-models`, `product-images`, `product-assets` and legacy `design-assets` buckets are public. `src/components/product/useProductPreview.ts` and `EditorViewport.tsx` resolve public model URLs. | Use approved public derivatives for catalogue display and access-controlled source/brand media for Studio and protected paths. Authorize by verified product/revision/build purpose before delivery. Include cache scoping, revocation/expiry, range requests and asset retention in the design. Do not imply that in-browser 3D makes authorized model bytes technically impossible to copy. |
| Saved designs, versions and working uploads | PARTIALLY_IMPLEMENTED. Phase 1 defines owner, brand, share and staff read paths. `design-uploads` is private under path-scoped policies. `RequireBrandAuth.tsx` and `RequireCatalogueEditor.tsx` are route gates. Prior `designs-rls.mjs` covers selected roles and uses synthetic rows. | Define member/manager rights, revoke behavior and share boundaries centrally. Re-evaluate access at each API and storage read. Involve legacy Composer separately where it has different hosted policy evidence. |
| Exported artwork | BLOCKED for integrated private delivery. Legacy Composer uploads PNG to public `design-assets`. `design_exports` metadata and storage object policies are separate. | Authorize by revision, output kind and brand; generate a private derivative and deliver with approved short-lived or session-bound authorization. Use immutable artifact keys and separate retention. |
| RFQ rows | PARTIALLY_IMPLEMENTED. `design_quotes` read inherits parent design/share visibility. Insert checks design access, without binding `requested_by` to the current actor in that policy. Update is broad designer-staff permission. Local constraints independently reference design and version. | Derive brand and actor on the server, enforce same-parent relationship and allowed actions, and separate Sales operations from design sharing. A share must not independently grant RFQ, customer messages or quotation access. |
| RFQ attachments, quotes, customer communication and internal notes | NOT_IMPLEMENTED as integrated policy surfaces. The RFQ components use mock DTOs; local schema inspection exposed no matching communication or notification table. | Private attachments with request-linked authorization and upload validation. Customer thread, internal review and notification payloads each need explicit visibility and actor checks. |

| Actor | Target access and actions |
| --- | --- |
| Anonymous | Approved public catalogue metadata and derivatives when enabled. No Brand Library, private model/source objects, customer designs, artwork exports or RFQs. |
| Signed-in user without eligible brand membership | No brand-customer Studio library access by sign-in alone. D13 resolves account onboarding and current anonymous draft routing. |
| Authorized customer of Brand A | Public Library and Brand A products. Own or expressly eligible Brand A designs/versions and RFQs under D14. No Brand B records, files, transcripts or exports. |
| Brand A manager/owner | Same library scope, with brand team actions only where owner grants them. Clarify whether managers may read or submit colleagues' designs and RFQs. |
| Catalogue editor | Existing CMS permission is a separate capability. Approve scope for library assignment and preview independently from Sales and Super Admin. |
| WIN-CYC Sales | Authorized queue/assigned records and minimum necessary revision, artwork and customer data. Quoting and assigning rights are explicitly delegated; visibility to unassigned brands is a D14 decision. |
| WIN-CYC Super Admin | Full access to both product libraries and all brands/products. Audit cross-brand access and define operational permissions for designs, RFQ communications and role administration in D14. |

Local read-only SQL verified bucket flags, policy presence and relational constraints. Prior `scripts/e2e-local/scenarios/brand-scoped-product.mjs` and `designs-rls.mjs` supply bounded prior role evidence. The [hosted drift record](STEP1_DRIFT_REPORT_2026-09-30.md) documents historical legacy grants/policies broader than intended and the related storage evidence. No current hosted behavior was tested. For A02-B, build the deny/allow matrix across list, guessed direct IDs, alternate formats, storage URLs, range requests, cache behavior, sharing, role removal and write attempts, including two unrelated brands. Reuse D11 for image-generation authorization.

## 20. AUD-11 — Finished artwork and candidate export fidelity

The 3D Output Dock in `src/features/editor/components/EditorPanel.tsx` exposes saved versions only. The legacy `src/features/designer/pages/ComposerPage.tsx` captures a 2D DOM composition to PNG using `html2canvas` at scale 2 and null canvas background. `src/features/designer/hooks/useDesignExports.ts` accepts `png`, `jpeg` and `pdf` as record types. The hook's type list is not observed output support. Current fixture screenshots in §14 establish capture feasibility, with no customer export or export-fidelity certification.

| Candidate | Status for finished 3D artwork | Reuse and fidelity gate |
| --- | --- | --- |
| PNG, opaque or transparent | PARTIALLY_IMPLEMENTED through legacy 2D only | Reuse fixed-scene capture ideas. Verify requested pixel dimensions independently of device pixel ratio, true alpha with environment still lighting the model, sRGB/exposure, text/logos and no UI overlays. Test edge alpha and opaque fallback. |
| JPEG | NOT_IMPLEMENTED | Reuse approved raster scene capture with explicit flattening background, size and compression. Verify no transparent-mode claim and usable colour/branding. |
| PDF | NOT_IMPLEMENTED | Existing Build Plan spec-sheet proposal can wrap a pinned artwork render and structured quantities/SKU/finish information. Decide printable dimensions, layout, selectable text, approved font embedding and document purpose. |
| GLB / glTF | NOT_IMPLEMENTED | Installed Three.js r162 provides `node_modules/three/examples/jsm/exporters/GLTFExporter.js`. Test separate GLB/glTF output packaging, external re-import, correct metres/transforms, UVs and embedded assets. Shader patches, patina, embossed/printed branding and procedural material maps need qualification, baking or a disclosed unsupported capability. |
| OBJ + MTL | NOT_IMPLEMENTED | Installed `OBJExporter.js` handles geometry, normals and UVs; material/texture packaging and application-level baking are outstanding. Test units in the documented workflow, per-region material assignment and text/branding as exported geometry or textures. |
| STL | NOT_IMPLEMENTED | Installed `STLExporter.js` can write triangle geometry. Standard STL does not preserve finish, colour or textures and lacks embedded units. Verify mm convention, physical bounds, tessellated branding if allowed, geometry validity and solid readiness only when claimed. |
| Editable design data | NOT_IMPLEMENTED as an authorized download | Reuse versioned recipe and pinned refs. Specify import compatibility, restricted references, schema and retention. Exact replay is BLOCKED until the revision contract in §22 is approved and implemented. |

**E04 gate.** Start with pinned-revision whole-artwork PNG if approved. The capture contract should cover named camera views, custom camera policy, image dimensions, background, material fidelity, capture metadata and validated typography/branding. Selected-object export requires E01 and E02 ordering and visibility semantics. Define how masks, text and overlapping zones are represented, safe CORS/remote images, which models can be released and the maximum work size. Keep original source geometry and restricted logos out of any package unless allowed. Assign a private artifact ID, hash, precise source revision, format and fidelity limitations. Verify roundtrip and download permission independently for every candidate. Export is a permission to receive a specific artifact. WIN-CYC retains ownership of its product assets.

## 21. AUD-12–14 — Customer RFQ, Sales review and communications

The target journey runs from product discovery in either authorized library through 3D customization, saved revisions, finished artwork and a submitted RFQ, then through WIN-CYC Sales review, customer collaboration, quote and closure. Reuse the named-version flow and evaluate evolving the existing `design_quotes` model outlined in Build Plan step 4. Existing Draft/Submitted labels in prototypes are not evidence of routes or authenticated behavior.

| Requirement | Status and evidence | Reuse and qualification |
| --- | --- | --- |
| Select product, edit, save/reopen and manage versions | PARTIALLY_IMPLEMENTED for the complete customer journey. `src/pages/DesignerStudioTrimLibrary.tsx`, `src/features/editor/hooks/useAutosaveDraft.ts`, `useDesignVersions.ts` and `components/workspace/VersionsSection.tsx` provide current steps. | Preserve these workflows. Qualify library access, historical reproduction and E04 outputs before certifying the end-to-end journey. |
| Submit against a saved revision | PARTIALLY_IMPLEMENTED at data-model level. `supabase/migrations/20260917120000_designer_studio_phase1.sql` provides `design_quotes` with required version, requester, submission timestamp, quantity and notes. `src/features/designer/pages/ComposerPage.tsx:329` uses a “coming soon” action. | R01 should use the saved revision selection and a validated server transaction with idempotency. Reuse `src/components/designer-studio/CreateRFQDialog.tsx` for form concepts only. |
| Complete submission metadata | PARTIALLY_IMPLEMENTED. Current data can reference a design and product indirectly. No production submit path assembles the full specification. | Generate human-readable reference and server timestamp. Resolve requester, brand, product/SKU, revision, artwork preview and material summary from the selected version. Capture quantity and requested delivery date, special requirements and authorized supporting attachments. Decide single request line vs multi-product and quantity/dates validation (D15). |
| Customer RFQ history, status, clarification and quote viewing | NOT_IMPLEMENTED for a connected customer workflow. `src/components/designer-studio/RFQList.tsx`, `RFQDetail.tsx`, `WorkflowTimeline.tsx` consume `src/data/mockRFQData.ts`. No live route or query consuming `design_quotes` was found. | Reuse list/detail and timeline patterns with scoped server data. Remember current revisions, responses and quote versions; require separate customer-visible communications and authorized download. |
| Sales reception, queue, assignment, brand/customer and artwork review | NOT_IMPLEMENTED as an operational workspace. `design_quotes` has global designer-staff updates and `responded_by`, without queue assignment or captured request context. | Reuse versioned renderer and responsive list/detail patterns. Define authorized Sales queue and assignee rights, customer/brand triage, submitted 3D preview, SKU/material specification view and audit of assignment. |
| Feasibility, quotation, status and Sales notes | PARTIALLY_IMPLEMENTED as a four-status schema and generic response fields. The mock detail is wired to caller callbacks, with unrelated sample/production states. | Define signed-off feasibility outcomes and numbered quote artifacts or records. Keep internal notes and review events out of customer read models. Document amend/quote supersession, timeline and customer response. |
| Customer/Sales communication, in-app or email notifications | NOT_IMPLEMENTED for RFQ. Mock comments and UI toasts are present. Local table inventory and source search found no RFQ conversation, durable notification events or RFQ delivery worker. | Reuse existing UI patterns. Use durable actor/recipient/visibility records, event IDs, idempotent delivery and auditable retries. Reconcile any authorized existing email infrastructure before proposing provider changes. |

### Proposed role-bound lifecycle for D16 review

Current database values are `pending`, `responded`, `accepted`, `declined`. The mock statuses are separate demo values. Historical migration should require an explicit mapping for pending/responded business cases. No transitions below are represented as current production behavior.

| From | Proposed next state | Authorized action and customer exposure |
| --- | --- | --- |
| Draft | Submitted or Cancelled | Requester or approved brand delegate submits selected saved revision or abandons. Draft private to permitted actors. |
| Submitted | Under Review or Cancelled | Delegated Sales acknowledges or takes ownership. Cancellation authority and cutoff require approval. Visible to permitted customers. |
| Under Review | Clarification Required, Technical Review, Quotation Issued or Cancelled | Assigned/authorized Sales. Clarification text and quote visible after issuance; keep feasibility/internal notes private. |
| Clarification Required | Under Review or Cancelled | Customer reply can notify Sales and return to review by approved rule. Requested design changes follow §22 formal amendment. |
| Technical Review | Under Review, Clarification Required, Quotation Issued or Closed | Approved Sales/technical capability. Decide customer-visible status and external reason; internal review details private. |
| Quotation Issued | Accepted, Declined, Cancelled, or superseded quote as allowed | Authorized customer decides against exact quote revision; Sales authority for withdrawal/supersession needs approval. |
| Accepted or Declined | Closed | Authorized Sales records outcome. Preserve original quotation, acceptance or decline and timeline. |
| Cancelled | Closed or terminal by policy | Authorized Sales closes if the owner wants explicit closure. Retain prior events. |
| Closed | Terminal by default | Reopen via explicit permitted process or new linked request by owner policy. |

Transitions should enforce actor, expected current state and quote revision at the server. Preserve append-only visible state history, timestamps and auditable reasons. Define what “Under Review” reveals, when cancellation is possible and when customer change is a reply versus a resubmission. Keep event visibility immutable with later membership checks.

### Proposed notification and communication events for R04

All events below are **NOT_IMPLEMENTED** for integrated RFQ notification delivery. The channels are candidate choices for approval. Store the durable event at the same logical boundary as the state transition, then deliver independently.

| Event | Recipient and information boundary | Candidate channel, behavior or trigger |
| --- | --- | --- |
| Submission committed | Sales queue; customer sees submitted reference and revision | In-app for both. Optional email acknowledgement on approved policy with authenticated link. Idempotent re-submit emits one logical event. |
| Explicit acknowledgement | Requesting customer/delegate | In-app, optional email. Deduplicate against automated submission receipt if they represent the same operation. |
| Assignment/reassignment | Assigned Sales and relevant authorized team | Internal in-app. Optional internal email. Do not include internal routing data in customer notifications. |
| Clarification requested | Permitted customer participants | In-app and candidate email. Link to scoped conversation. Preserve exact public message and attachments under access controls. |
| Customer reply or amendment | Authorized Sales/assigned queue | In-app and candidate email. Mark the response as customer-visible. Preserve request revision ID. |
| Quotation issued or superseded | Permitted customer participants | In-app and candidate email with authenticated quotation link. Record quote revision; keep terms and attachments private. |
| Accept/decline or other visible status change | Authorized counterparties by D16–D17 | In-app; candidate email per status/role. Exclude private technical notes. |
| Internal note and technical handoff | Authorized Sales/technical staff | Internal history and optional internal in-app alert. Keep out of every customer view and delivery payload. |

Proposed acceptance covers recipient access at event creation and delivery, revoked membership, confidential fields, idempotent retries, duplicate and out-of-order events, transient failure, communication chronology and attachment authorization. External delivery providers require separate owner approval.

## 22. AUD-15 — Design revision and RFQ integrity

| Requirement | Status and verified evidence | Required decision or gate |
| --- | --- | --- |
| Saved version as stable origin | PARTIALLY_IMPLEMENTED. `20260917120000_designer_studio_phase1.sql` requires recipe/snapshot and a version FK; local RLS exposes no change policy for normal version updates/deletes. `useDesignVersions.ts` has a separate pointer update. Local read-only introspection found zero versions and zero quotes. | Treat a selected, server-validated version as submit input. Distinguish it from the mutable draft/current pointer. Preserve existing restore as a new edit. Race and failure qualification pending. |
| Same design, version, brand and actor on submission | NOT_IMPLEMENTED as a verified invariant. Local constraints checked two separate FKs and no same-parent relationship, matching migration source and prior hosted metadata. Current insert policy authorizes the supplied design, and actor consistency is not checked by that policy. | Enforce version belongs to design, brand derives from authorized design, and requester derives from identity. Bind/re-check all four in the submission transaction. Include analogue for `current_version_id`. |
| Immutable model, product and finish manifest | PARTIALLY_IMPLEMENTED. `src/features/editor/lib/versionSnapshot.ts` saves product/finish and scale fields with model SHA-256 null. §15 documents alternate/model-retention and live-replay gaps. | Pin selected asset/dependencies and checksums, scale, topology and mapping versions, historical SKU/variant/finish values, official material revision or exact custom recipe, branding bytes/fonts, per-target overrides and resolved gradient assignments. Qualify physical and optical reproduction at A02/M02/E03. |
| Exported preview, sales playback and quotation reproduce submitted specifications | NOT_VERIFIED end-to-end. `fetchVersionRecipe` reloads recipe and does not load its snapshot. No connected Sales preview or export exists. | Use a common read-only pinned resolver for submitted artwork, material summary, generated previews and quote lines. Link export hashes to the submitted version. Treat unsupported historical assets as explicit degraded cases and reject new submissions requiring unavailable inputs. |
| Later edits, deletion and formal RFQ revisions | NOT_IMPLEMENTED as workflow. Version FK uses delete restrict while `design_quotes.design_id` cascades on design deletion. This leaves business retention undefined. | Make subsequent customer changes produce a new named version and explicit amendment. Preserve request ID with an append-only sequence, timestamps, supersession linkage, actor and exact version. Decide when a new request is required and which past revisions the customer can see. Preserve quotes against the exact submitted revision. |

**R01 gate.** Submit one captured payload once under a validated transaction. Require stable identity, deduplicated retries, same-parent revision, scoped private attachment refs, complete specification, and a documented failure/rollback path when bytes are missing. Test draft autosave and simultaneous catalog edits, model replacement and archival, brand revocation, request amendment and unchanged prior previews and quote specs. Separate lawful retention, cancellation, archive and data-deletion policy before enabling real submissions.

## 23. Consolidated coverage and implementation sequence

| Audit | Completed and remaining boundary |
| --- | --- |
| AUD-01–08 | Original evidence preserved in §§11–16. Rechecked the branch and remote, documentation/worktree state, live local services and relevant policy/catalogue dependencies. The original asset, material and renderer qualifications retain their original checkpoints. |
| AUD-09 | §18 compares actual CMS controls and publication rules to the two-library contract. |
| AUD-10 | §19 records actor and surface access with local metadata and prior role evidence. Hosted policy, direct runtime all-role coverage and signed source delivery await qualification. |
| AUD-11 | §20 documents legacy PNG, candidate exporters and fidelity/licensing gates. Actual 3D export fidelity remains unverified. |
| AUD-12 | §21 separates usable version primitives and quote schema from the missing customer flow. |
| AUD-13 | §21 identifies prototype UI and current staff policy. Sales queue and operational role certification are open. |
| AUD-14 | §21 specifies candidate events, lifecycle, visibility and delivery criteria. No email was sent. |
| AUD-15 | §22 verifies local same-parent integrity gap and defines immutable reproduction and amendment gates. |

1. **A02 and A02-B first.** Agree library/publication semantics, Registry and immutable revision model, brand/source delivery boundary, defaults for legacy rows and authority split. Review candidate SQL/RLS/storage and server interfaces before implementation. Reference Build Plan Steps 1–2 and the original drift record.
2. **A06, A03, A04 and A05 as dependencies permit.** Qualify CMS controls with the new read contract before wide intake. Stage approved models and authorized derivative imagery separately. Release the catalogue and Studio views together when they resolve the same identities and enforce distinct eligibility. Owner approves publication independently.
3. **M01/M02 and E01–E03.** Follow existing technical/factory gates and portable material definitions; use the revision contract for material, editing and replay. Preserve compatible source formats and existing individual editing. Avoid any automatic restart of G1.
4. **E04 and R01 on the shared revision contract.** Agree fidelity and artifact IP policy up front. Scope an approved PNG/preview first. R01 needs a pinned preview plus material and product specs, and can proceed independently of advanced mesh exports, every finish calibration or advanced editing features that are outside the first accepted submission profile. Allowed feature scope must be explicit.
5. **R02–R04.** Use the same pinned renderer and quote contract in Sales. Set roles and state transitions before wiring the customer collaboration and notification UI. Build Plan step 4 is the existing quote/queue anchor. Steps 5 and 7 remain the PDF and bake/export anchors.
6. **Q01.** Verify all §10 criteria plus independent library switches, direct access, cross-brand isolation, approved export fidelity, deterministic immutable RFQ, Sales and customer workflows, history, role revocation, email/in-app outcomes where approved, responsive behavior and measured performance. Use both unrelated brand identities and Super Admin, and exercise Sales privilege separation. Publish only with explicit owner approval.

**Current execution gate:** The [A02/A02-B contract and decision package](WIN-CYC-A02-A02B-CONTRACT.md) is prepared. See §25 for the exact resume point. P0 remains a completed documentation checkpoint.

## 24. Owner decision register — v1.3 additions

The two libraries, WIN-CYC ownership, independent surface controls and immutable RFQ revision requirement are owner decisions already recorded in §§18 and 22. The choices below qualify their implementation.

| ID | Decision | Recommendation and gate |
| --- | --- | --- |
| D13 | Audience and listing policy | Decide whether Brand Library products can appear in a signed-in catalogue and what logged-out discovery may expose. Approve Studio access for membership, direct links, anonymous drafts, reassignment and archive. Apply A02-B before A06 release. |
| D14 | Super Admin, catalogue editor, Sales, technical and brand-member capabilities | Approve global/assigned Sales scopes, delegation and brand team access. Decide what sharing does to live/archived designs and separate RFQ visibility. Align with D11 and hosted drift review. |
| D15 | RFQ scope and formal revisions | Approve single or multi-product requests, quantities/date rules, attachment classes, explicit amend vs new request, quote supersession and audit requirements. Reference D08 for ownership of 3D outputs and data shape. |
| D16 | Status transitions and customer-visible information | Confirm the §21 transition table, acknowledgement, cancellation/closure, technical-status exposure, quoting and permissions for acceptance or decline. Adopt explicit mapping for any legacy quote rows. |
| D17 | Notification channels, recipients and retention | Approve event/recipient matrix, customer preferences, email contents and service. Verify existing delivery permissions first. External providers require separate approval. |
| D18 | Export entitlement, fidelity tiers and retention | Approve format-by-format release, candid fidelity limits, geometry/branding use rights, background/resolution/scope defaults and role-specific artifact lifetimes. Align quote/design/attachment retention and archive/delete rules with D03 and D15. |

## 25. Master Goal Register

**Goal.** Deliver WIN-CYC v1.3 through Q01 integrated acceptance. This register uses the roadmap IDs in §3 and reuses AUD-01–15 as evidence labels. Build Plan Steps 1–2 inform A02/A02-B. Steps 4–5 and 7 anchor RFQ, PDF and bake/export work. The original owner decisions remain in §§17 and 24.

**Checkpoint baseline and evidence — 4 December 2026 (Hong Kong).** A02/A02-B contract preparation **PASS**; D01–D03, D11, D13 and D14 are approved and the pure local resolver fixture passes. At the start of this checkpoint, `Ivanwongclub/linea-menu-magic`, branch `dev`, was at local HEAD `a187d85fcbe3ee4f3858241f311981e576a7e97c`, tracking `origin/dev` at `b57a5ca53683e05c7f88af85b00601acdaff4bb1`, four commits ahead and zero behind. This checkpoint adds the resolver source/tests and updates the persistent plan and contract. The separate detached/prunable worktree was left untouched. Prior evidence records local calibration and Supabase REST endpoints returning HTTP 200; the current anonymous probe confirms public product reads but receives PGRST205 for `product_model_formats`, and does not verify hosted RLS/storage/function policy. The already-running local Supabase project was inspected with SELECT only and not reset. Lovable Publish for `www.wincyc.com` is the documented target. Hosted frontend remains unverified. G1-R5B-R01 remains the technical checkpoint. Factory visual acceptance is pending.

| ID | Status and dependency | Acceptance and outstanding gate |
| --- | --- | --- |
| P0 | Complete, AUD-01–15 in §§9, 11–23 | Canonical baseline and gap classifications recorded. Hosted qualification remains open. |
| A01 | Complete for inspected inventory | Hash, scale and taxonomy evidence in §12. Wider inventory and rights belong to A03/D04. |
| A02 | Owner approved contract; local resolver and mapping dry run pass; persistence adapter pending hosted schema reconciliation | Canonical product and physically validated immutable binding, independent flags and revision-safe history. Schema/revision persistence and migration remain unimplemented. |
| A02-B | Owner approved policy contract; synthetic authorization fixture and local policy inspection complete; hosted policy verification pending authorized access | Scoped roles, two brand contexts, full/range access, cache and revocation checks. No RLS/storage changes are included here. |
| A03 | Pending A02/A02-B and D04 | Approved rights, units, scale, dependencies, geometry and staged manifest. |
| A04 | Pending A03, D05 and D11 | Deterministic derivatives and safe publication with a no-op second dry run. |
| A05 | Pending A02/A02-B, A06 and model/media eligibility | Same product and revision across catalogue and Studio, with direct/list parity and responsive journey. |
| A06 | Pending A02/A02-B and CMS capabilities | Library and brand validation, independent intent flags, publication and readiness derivation. |
| M01 | G1 evidence preserved; broader calibration awaits D06 | Traceable physical references, supported mapping and factory visual acceptance. |
| M02 | Pending stable A02 references and D06–D08 | Shared rendering contract, pinned official/custom values and verified assignments. |
| E01 | Single selection verified; revision-aware work awaits A02 | Stable topology-aware refs, tree/viewport agreement and legacy recipe compatibility. |
| E02 | Pending E01, M02 capabilities and D07–D09 | Eligible mixed selection, atomic bulk apply/cancel/undo/redo and replay. |
| E03 | Pending E02 and D09–D10 | Discrete ordered assignments, deterministic endpoints and exact save/reopen. |
| E04 | Pending A02/A02-B, fidelity inputs and D18 | Protected exports from pinned revisions with format checks. Selected-object export also needs E01/E02. |
| R01 | Pending A02/A02-B, pinned preview/specs and D08/D15 | Idempotent same-parent immutable submission with authorized attachments. Advanced mesh exports are independent. |
| R02 | Pending R01 and approved D14 Sales capabilities | Scoped queue, assignment, pinned preview/specs, notes and quotation. |
| R03 | Pending R01/R02 and D15–D16 | Role-bound transitions, formal amendments and visibility-scoped histories. |
| R04 | Pending R03 and D17 | Durable and idempotent notifications and communication with approved channels. |
| Q01 | Pending implementation gates and D12 | Functional, isolation, replay, export, customer-to-Sales, responsive, performance and regression evidence. |

**Changed files and verification.** A02/A02-B recommendations D01–D03, D11, D13 and D14 were approved by the owner on 4 December 2026. A versioned pure local read contract and synthetic tests now exist at `src/features/products/lib/productAssetResolver.ts` and `scripts/e2e-local/unit/product-asset-resolver.test.mjs`. All 117 local unit tests pass, targeted ESLint and TypeScript checking pass, and the production build passes with existing Tailwind, Browserslist and large-chunk warnings. Read-only local mapping found 52 products (27 active, 25 draft), three active public products, three primary-model rows all scale-confirmed, and one valid STL alternate row with matching primary and scale. Four downloaded local model objects all match the corresponding recorded source hashes; both GLBs pass magic checks and both STLs match declared lengths. Local runtime policy inspection confirms public-read `product-models` and catalogue-editor storage writes. `user_has_brand` checks membership rows but does not check whether the brand is active, which must be reconciled with approved D13 before policy changes. Local migration comparison found all 35 repository migrations applied plus one intended local E2E seed version. The anonymous hosted probe returned 60 active Public Library rows, 23 with confirmed primary scale and 37 without a primary model; no brand-assigned row was exposed anonymously. Hosted/local catalogue counts differ materially and are not treated as one reconciled snapshot. `product_model_formats` returned PGRST205/404 in anonymous PostgREST, so authenticated hosted schema/RLS/storage inspection is still required. The already-running local project was inspected read-only; no reset was performed. No reader is switched; no schema, policy, data, asset or deployment change was made. Existing G1 evidence remains preserved.

**Owner decisions and exact resume point.** D01–D03, D11, D13 and D14 are approved as recommended. The pure contract, synthetic tests and read-only local mapping/policy inspection are complete. Before persistence or RLS/storage implementation, obtain authorized schema-level hosted access or a current export, reconcile the `product_model_formats` discrepancy and local public-bucket/brand-membership policy findings, and test the reviewed migration in a non-destructive isolated environment. No database was reset. D04–D10, D12 and D15–D18 remain gated for their affected workstreams. Follow separate review boundaries for image generation, imports and publication.

### 25.1 A03 owner gate — D04 asset rights and physical identity

**Recommendation for approval.** Approve preservation-only technical preflight of the already referenced sample assets. Keep source bytes, original model transforms and existing product identities unchanged. Do not upload, replace, bind a new format, publish, or infer product identity, rights, source units, physical dimensions, finish applicability or texture permission from filenames or matching bounds. A model becomes intake-eligible only after its product owner supplies the data listed below and the bytes/dependencies pass validation.

| Sample | Existing evidence | Required owner confirmation before intake |
| --- | --- | --- |
| 20 mm Shank Button | Supplied STL hash matches the recorded source; 12,238 triangles, 19 disconnected components, current factor 1 mm/raw unit, total Y extent 45.956 mm while the catalogue label is 20 mm. | Identify the intended 20 mm feature, measurement datum, included components and target variant. Keep the STL and existing transform unchanged until that physical reference is confirmed. |
| MO06 | Registered GLB sample and prior browser evidence; no alternate format registered. | Confirm product/SKU identity, source rights, units, physical primary dimension and target/default variant. State which finishes apply. The recorded scale factor and primitive count are technical evidence, not proof of physical units or commercial rights. |
| MO09 | Registered GLB and STL samples; their stored factors differ. Matching bounds do not prove equivalent topology, zones or finish appearance. | Confirm identity, rights, units, physical reference dimension and variant. Approve an equivalence test against a physical/reference measurement before treating GLB and STL as interchangeable. Confirm per-finish applicability. |
| MO09 OBJ+MTL | OBJ and MTL hashes are recorded; the native `bump_cross_hatch.png` dependency is absent. | Supply the original texture with its usage rights and dependency path. Until then, keep the bundle incomplete and do not claim native appearance equivalence. |
| F16743(PH51772) STL | Original hash is recorded; its header declares 23,234,534 bytes while the file contains 23,226,784. A separate repaired copy has a different hash. | Supply a valid source export and confirm product/SKU, rights, units, physical dimensions/datum, target variant, taxonomy and finish applicability. The repaired copy is not approved by passing a length check. |

**Approval response requested.** Approve the preservation-only preflight recommendation as a whole, or provide amendments by sample. For each sample intended for onboarding, provide the source owner/rights, declared units, primary physical dimension and datum in millimetres, target/default variant, product identity/SKU, taxonomy, and applicable finishes. For MO09 OBJ+MTL include the original texture. For the Shank Button state which feature is nominally 20 mm. For F16743 provide a valid re-export. Until resolved, A03 remains blocked for intake and publication; independent parser/fixture work may use synthetic or already authorized test inputs only.
