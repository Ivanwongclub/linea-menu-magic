# Proposed next build plan

This proposal is for ChatGPT/product-planning review. It is based on docs/project/CODEBASE_AUDIT.md and is not an implementation decision.

The [WIN-CYC Master Enhancement Plan v1.3](WIN-CYC-MASTER-ENHANCEMENT-PLAN.md) records the current P0 baseline, AUD-01–15, A02/A02-B proposals and owner decisions. The audit notes below retain their original dates.

## Guardrails

1. Keep the new 3D editor (designs) and legacy composer (design_sessions) explicit; do not create a third overlapping design model.
2. Treat hosted Supabase as a required deployment surface. Compare its migration ledger, RLS, storage and edge functions before schema work.
3. U11 is verified and closed on the local tree, but remains uncommitted and unpushed; the repository-wide suite is green after two minimal scenario-harness fixes.

## Audit gate refresh — 2026-10-07

The comprehensive read-only audit was refreshed against the current dirty tree.
The repository is buildable and has 83/83 unit tests passing, but lint remains
red at 47 errors and 43 warnings. The source confirms two live studio systems:
the legacy `design_sessions` composer and the newer `designs`/`design_versions`
3D editor. Do not introduce a third design model.

The deployment target is Lovable Publish for the Vite frontend, with Supabase
project `otkuqwpsgxzlaxbclbfi` as a separate backend surface. No deployment
manifest or CI deployment pipeline is tracked, so hosted frontend settings,
Supabase migration/function state, and runtime role behavior remain outside
local proof.

Step 1 remains the next gate and is **not complete**: supplied hosted exports
show migration-ledger divergence, broad legacy policies, 34 design-table
constraints, and storage policy shapes, but not complete runtime/API role
behavior or Edge Function deployment inventory. No policy remediation is
authorized from documentation alone.

MO06 and MO09 are not present as identifiable repository milestones, routes,
migrations, or scenarios. Keep their product-specific intake unstarted until
the owner's bulk-upload analysis under D04. The earlier question about whether
quotes concern the product alone or the product plus saved 3D artwork has since
been resolved under D08; retain that workflow decision and do not reopen it as
a prerequisite for the deferred product batch.

## Focused MO06/MO09 onboarding plan — 2026-10-07

This is a read-only onboarding proposal, not an implementation start. The
repository contains neither `MO06.obj` nor `MO09.obj`, and no product rows for
either model were found. The current flow can onboard them without a new
feature when the missing product and geometry inputs are supplied:

1. A catalogue editor uploads one `.obj` through the existing product-model
   CMS flow. The file is written to `product-models/models/<productId>/<timestamp>.obj`;
   the client parses raw bounds, stores `products.model_storage_path` and
   `products.model_raw_bounds`, and removes the previous object after a
   successful replacement.
2. The editor reads the product by slug/id, obtains the public
   `product-models` URL, loads it with Three.js `OBJLoader`, applies the stored
   millimetres-per-raw-unit factor and selected-size ratio, and renders finish,
   colour, zones and branding behavior.
3. The CMS must confirm a unit or physical-dimension calibration before the
   buyer editor opens the model. The reference size comes from
   `product_size_variants.size_primary_mm`; replacing the path resets scale and
   branding metadata.
4. The Parts scene tree currently reports direct mesh children in OBJLoader
   file order. It displays `mesh.name` when an OBJ `o`/`g` name is present and
   falls back to `Object <n>` otherwise. Rows can be selected, hidden, isolated
   and used
   by zone/branding logic; the factory-lettering row is a separate marked-group
   control and is not itself selectable. Therefore unnamed MO06/MO09 files can
   render and be selected as default objects; material sections must not be
   treated as semantic product parts. The current fallback is `group_<n>` and
   should become the agreed `Object <n>` label; a rename-later path is not yet
   verified.

### Required owner inputs and acceptance criteria

Before wiring either product, obtain the two OBJ files (without uploading them
in this planning step), checksums, source-unit declaration, physical primary
dimension in millimetres, target/default size variant, and product identity
(slug, item code, names, material/metal flag, finish/colour and publication or
brand ownership). Because the supplied models have no physical units or
dimensions and no OBJ object/group names, the current evidence cannot establish
their scale or stable scene-tree/branding mapping.

The onboarding gate is: local OBJ preflight parses both files with finite raw
bounds and expected mesh count; each product has a matching size variant and a
confirmed scale; the editor loads by product slug/id; the Parts list exposes
the unnamed file as an `Object <n>` row and selection/hide/show work without
claiming material sections are semantic parts; and catalogue-editor
upload/public-read/outsider-write behavior is verified in the authorized
local/hosted role test. No model is considered ready while
`model_scale_status` is `unconfirmed`.

### Schema, security and Step 1 impact

The local flow itself requires no new schema, RLS, storage-policy, or Edge
Function change: it uses existing `products`, `product_size_variants`,
`products.model_*` columns, and the `product-models` bucket/policies. This is
conditional, not an assumption about production. Before any hosted upload,
read-only evidence must confirm those columns, the bucket, effective public
read, catalogue-editor write, and outsider denial in project
`otkuqwpsgxzlaxbclbfi`; if they diverge, stop and reconcile rather than adding
an unreviewed migration or policy.

### Hosted product-model path probe — 2026-10-09

Using the existing `.env` publishable client only, anonymous read-only REST
queries accepted the product model columns (`model_storage_path`, raw bounds,
scale and branding fields) and the relevant `product_size_variants` fields
(`size_primary_mm`, secondary size, label, default and sort order), both HTTP
200. A known existing public object in `product-models` also returned HTTP 200.
No hosted product row matching MO06 or MO09 was visible. This confirms the
ordinary public catalogue/model read path for an existing model, not the
catalogue-editor write policy.

The hosted bucket metadata endpoint did not provide policy metadata through
the anonymous probe. Catalogue-editor upload/association and update/delete,
outsider denial, and effective policy expressions remain untested: the repo
contains local disposable E2E credentials only, and no hosted user session or
read-only policy-catalog access was available. No upload or write was attempted.
The local migration/export evidence still describes the intended shape as
public `product-models` read with catalogue-editor writes; hosted runtime role
behavior is not claimed from that shape.

### OBJ scene-tree labels and renaming — 2026-10-09

Status: **implemented and browser-verified**. Unnamed OBJ mesh children now
display one-based `Object 1`, `Object 2`, etc. instead of `group_<n>`. Parts
rows retain index-based selection and hide/show behavior, and a pencil action
opens an inline rename control. Empty names remove the override. Custom labels
are stored as optional `part_names` in the existing recipe JSON, so draft
autosave and `design_versions.recipe` carry them without a migration or hosted
data change. Older recipes remain valid and read forward unchanged.

Focused evidence: `scripts/e2e-local/unit/part-names.test.mjs` covers fallback
numbering, trimming/clearing, and recipe normalization; the full unit suite
passes; `npm run build` passes with the existing warnings; targeted ESLint is
clean; and `E2E_PORT=8123 E2E_SUITE_ONLY='parts-list' npm run e2e:suite` passed
1/1 in 29 seconds. The browser scenario verified rename read-back after reload
and then continued the existing hide/show assertions. MO06/MO09 were not
uploaded or used.

No database migration, RLS/storage-policy change, hosted write, deployment,
commit or push was made. The rename is keyed to OBJ child index; changing a
model file can therefore require rechecking labels, while semantic product
parts are still not inferred from material groups. **Superseded next-step
note:** the 2026-10-09 proposal to gather MO06/MO09 dimensions and onboard the
models individually predates owner decision D04. Keep that product-specific
work deferred until bulk upload and analyze the uploaded batch once, as D04
requires.

Step 1 gaps that directly affect these products are the hosted ledger/schema
status for product/model columns and size variants, `product-models` bucket and
object-policy metadata, and safe catalogue-editor/member/outsider runtime role
tests. Edge Function inventory is not a dependency of direct OBJ upload/display
unless image generation is explicitly included. Legacy `design_sessions`
policy drift, design-table cross-column constraints, design-assets and
flipbook-assets rules, and new-editor share/quote/version role tests do not
block basic model onboarding; they remain general Step 1 gaps. No hosted policy
change is recommended from exports alone.

### Current next action

Do not obtain or reconstruct product-specific MO06/MO09 metadata now. Under
D04, wait for bulk upload and then analyze product identity, rights, units,
dimensions, dependencies, target variants and finish applicability across the
batch before binding or publishing records. Continue independent approved
workstreams meanwhile. Hosted catalogue-editor/member/outsider authorization
evidence remains a separate A02 gate; do not change schema or policies without
the required hosted evidence and owner approval.

### Audit-derived next sequence

1. **Close Step 1 read-only reconciliation.** Obtain the complete hosted
   migration ledger, constraints/indexes/triggers/grants/policies, storage
   metadata and expressions, Edge Function inventory/configuration, and safe
   anonymous/outsider/member/manager/catalogue-editor/staff role tests. Preserve
   the 34 observed constraints as PostgreSQL/RDS requirements. Do not change
   hosted or local schema during evidence collection.
2. **Make the studio boundary decision.** Name the authoritative route/table
   owner for the legacy composer and the 3D editor; decide retention/archive,
   staff visibility, sharing, quotes, version freezing, and output semantics.
3. **Defer product batch mapping per D04.** After bulk upload and batch
   analysis, define the product identities, rights, units, geometry, variants
   and finish applicability before adding records to the implementation
   sequence. Do not process MO06/MO09 as individual onboarding exceptions.
4. **Implement the chosen product milestone.** Keep implementation separate
   from reconciliation, and require unit, local RLS/storage, and browser
   evidence before marking it complete.

## Sequence

### 0. U11 — completed verification (2026-09-28)

Scope/result: reviewed the complete diff and untracked BottomSheet.tsx / WorkspaceContext.tsx; ran the targeted hybrid-controls and workspace browser scenarios on the labeled disposable local stack, then attempted the full suite.

Acceptance: **met**. At 390px the sheet reached peek/half/full; the viewport measured 544/349/200px; expanded Check also measured 200px; the page stayed 390px wide with no offenders; all three tabs and one content surface per tab were verified; Parts state survived reload; Reset changed chrome while preserving the design recipe.

Tests: 83/83 unit tests passed; npm run build passed; E2E_PORT=8123 E2E_SUITE_ONLY='hybrid-controls|workspace' npm run e2e:suite passed 2/2 in 3m41s. The initial full suite was 46/48 in 20m21s; after minimal scenario-level fixes for persisted Parts state and duplicate-toast/read-back timing, the complete rerun passed 48/48 in 23m20s. Logs: /tmp/linea-e2e-suite-triage-full/.

Harness triage review: **passed**. The two initial failures were reproduced,
classified as scenario/harness collisions, corrected only in the affected
scenarios, and rerun successfully. The final reported evidence is 48/48 full
E2E, 83/83 unit tests, and a passing production build. No application feature
code was changed by the triage.

Known limit: the >50-row virtualization UI path remains unit-tested only; the local Polo fixture has 33 groups. Full-suite logs are in /tmp/linea-e2e-suite-full/.

### 0.1. U12 — deck and workspace rulings (2026-09-28)

Status: **verified/complete**. After Docker Desktop capacity was increased,
the labeled stack was reinitialized with the documented command and the deck
runner completed against the current U11 tree. Three narrow U11-aware harness
corrections are present: persisted phone tabs are made explicit before the
mobile shot, the shot switches from Layers to Properties before editing a new
text layer, and the relief locator targets the Properties surface.

Deck result: `E2E_PORT=8123 npm run deck:shots` returned `ok: true` with 26
shots. The only skip was the documented absence of trim OBJ fixtures. The
fresh `reports/deck/manifest.json` contains 26 entries; every referenced PNG
exists, is nonblank, and was independently checked at 2880×1800 desktop or
780×1688 mobile device-scale dimensions. The three mobile captures visibly
show the Layers sheet, finish picker, and Properties segment respectively.
The runner still logged the known React `fetchPriority` warning and local 503
resource warnings; neither caused a shot failure.

Final workspace rulings recorded for the next successful re-shoot:

- Desktop remains a fixed left/right workspace column; its width, side,
  collapsed state, section state, phone snap and phone tab are chrome state
  persisted per user and layout version.
- Phone width is 390px with one bottom sheet and three snap points — peek,
  half and full — while the viewport is clamped to at least 200px. The sheet
  segments are Layers, Properties and Check; each segment exposes one content
  surface, with manufacturing lines owned by Check on phone.
- Layers owns creation/listing; Properties owns the selected layer's content,
  relief and placement controls. Parts is folded by default and its state is
  persisted with the workspace.
- Reset workspace restores chrome only: it does not alter the recipe,
  selection or camera. `?calibration=1` remains the deterministic layout path.

Relevant checks after the runner edits: **83/83 unit tests passed**, `npm run
build` passed with the existing Browserslist/Tailwind/chunk-size warnings, and
`git diff --check` passed. Exact logs and the completed U12 evidence are in
`docs/project/SESSION_LOG.md`. U12 is complete; Docker capacity is only a
precondition for future E2E runs. Do not start Phase 8 in this task.

Capacity note (2026-09-28): the VM had 7.8GB free before the successful reset
and capture, but reported 0 bytes free again after the run while the host had
113GiB free. The labeled stack was not cleaned up and unrelated resources were
not touched. This is an environment-maintenance concern for future E2E runs,
not a U12 acceptance failure; do not prune globally.

### 1. Hosted/local schema and security reconciliation

Scope: read-only compare hosted migration history, effective RLS, storage buckets/policies, edge-function configuration and legacy workspace policies. Resolve whether broad legacy policies remain effective.

Dependency: Supabase read-only project access.

Acceptance: dated drift report identifies every mismatch and authoritative environment; no SQL is applied during this step.

Tests: anonymous/outsider/member/manager/catalogue-editor/staff RLS and storage path matrix; edge-function auth/service-role review.

Risk: production inspection is high impact; keep it read-only.

### 2. Choose the studio product boundary

Scope: decide whether legacy composer is maintained, migrated or retired; define whether “design” means a 3D recipe, 2D composition, or both; define ownership, staff visibility, shares, archive and version/output semantics.

Dependency: step 1 and product-owner decision.

Acceptance: one-page domain contract naming table and route ownership plus the migration/non-migration decision.

Risk: skipping this creates a third overlapping persistence model.

### 3. Phase 8 shares (chosen model only)

Scope: share creation/revocation/recipient access using design_shares only if step 2 confirms the new model; do not silently share legacy sessions.

Dependencies: steps 1–2 and existing visibility helpers.

Acceptance: owner/manager/staff can create/revoke; recipient can read but not mutate; revoked access stops; anonymous behavior is specified.

Tests: RLS/API matrix and route-load browser scenarios for owner, recipient and revoked states.

Risk: token/URL handling needs a threat-model review.

### 4. Quote request and staff queue

Scope: use design_quotes for a minimal request/status flow and define whether a request references a live draft or immutable version.

Dependencies: chosen model, shares, hosted RLS verification.

Acceptance: buyer submits once; staff sees only permitted designs and can change status; recipe/snapshot is deterministic; duplicate and unauthorized updates are specified.

Tests: RLS, insert/update/read-back E2E and retry/idempotency cases.

### 5. Spec-sheet PDF/output contract

Scope: first Output socket feature: a spec sheet from a frozen version; defer OBJ/GLB/STL until units and manufacturing rules are approved.

Dependencies: versions, quote semantics and phase 10/12 rulings.

Acceptance: PDF contains product/finish/size/layers/warnings, labels recovered values, and remains reproducible after live catalogue edits.

Tests: fixtures, rendered PDF inspection, route E2E and download read-back.

### 6. Upload/scene-tree phase 11

Scope: scene tree, selection/hover/hide/isolate, import dialog, units, scale/calibration and branding recovery for uploaded OBJs. Reuse existing CMS scale/branding fields where valid.

Dependencies: schema reconciliation, completed U11, and phases 4a/4c/4d.

Acceptance: editor can replace a model, confirm/calibrate, inspect groups, recover branding and prove stale scale/marks do not survive replacement.

Tests: trigger tests, CMS/browser scenarios, malformed OBJ/replacement and mobile layout regression.

#### Phase 11 local follow-up — isolate control — 2026-10-09

Status: **implemented and browser-verified** as the smallest remaining local
OBJ editor control. The Parts scene tree now has an index-based isolate toggle:
it hides every other reported mesh child, leaves the selected target visible,
and toggles back to all visible. The edit uses existing `hidden_groups` recipe
state, so selection, hide/show, autosave and reload behavior remain on the
existing path. No schema, hosted permission, model metadata or upload is
needed.

Evidence: the focused `parts-list` browser scenario passed 1/1 in 30 seconds
after verifying isolate, restore-all, hide/show, rename and reload persistence;
the full unit suite passed 86/86; the production build passed with existing
warnings; targeted ESLint passed; and `git diff --check` passed. The first
focused attempt timed out at the old post-hide assertion because the scenario
needed to account for isolate's restore-all state; that harness assertion was
corrected and the rerun passed. This is recorded as a test-sequencing fix, not
an application failure.

Remaining Phase 11 items are import-dialog/first-import UX and any additional
hover/fit policy decisions not required by the current local acceptance. The
existing CMS replacement path already resets scale and branding metadata and
has browser coverage; do not reopen it in this task. Keep MO06/MO09 wiring
paused until dimensions and target variants are confirmed.

#### Phase 11 local follow-up — first-import dialog — 2026-10-10

Status: **implemented and browser-verified** as the smallest explicitly
planned import UX gap. The CMS OBJ editor now holds a first selected `.obj`
file in a confirmation dialog before the first storage write. The dialog shows
the filename and offers Cancel or Import OBJ. Cancel clears the pending file
without changing the product; confirmation calls the existing upload mutation.
Replacement remains immediate and therefore preserves the existing replacement
reset path for scale and branding metadata. Invalid extensions continue to be
rejected before either path. No schema, migration, hosted data, model upload,
publication, or deployment change was made by this task.

Evidence: `cms-model-scale` passed 1/1 in 12 seconds after asserting the
first-import dialog, cancel-without-upload, confirmation, and the existing
scale confirmation/calibration/measurement flow. The first attempt failed only
on an immediate DOM-removal assertion; Radix keeps the dialog mounted while its
close animation runs, so the scenario now waits for hidden state and passes.
The full unit suite passed 86/86, targeted ESLint passed, production build
passed with the existing Browserslist, ambiguous Tailwind utility, and
chunk-size warnings, and `git diff --check` passed.

Remaining Phase 11 candidates are any separately approved hover/fit policy
decisions. Keep MO06/MO09 wiring paused until dimensions and target variants
are confirmed; do not begin Phase 12.

### 7. Bake/export phase 12

Scope: boolean/cleanup/bake and documented OBJ mm, GLB metres, STL output, tied to an immutable version.

Dependencies: phase 11, manufacturing thresholds, worker/storage/download strategy.

Acceptance: deterministic names, validated geometry, documented units and clear failure state.

Tests: fixture meshes, scale assertions, artifact inspection, worker resource limits and browser download E2E.

Risk: decide worker/background-job strategy before UI commitment.

## Open decisions for review

- U11 is accepted against targeted browser criteria and the full local suite is green; review the two scenario-level harness fixes with the next milestone if desired.
- Which studio system owns future shares, quotes, PDFs and exports?
- Is hosted Supabase authoritative, or will this repo become authoritative after controlled reconciliation?
- **Resolved in part:** snapshot v2 fingerprints selected model bytes and loose OBJ/MTL texture dependencies, verifies historical paths before reopening, and refuses mismatches (§§25.80–25.82, §25.96). Primary and alternate replaced/unlinked bytes are now retained, but there are no immutable asset/material revision records or safe reference-aware garbage collection, and no authorized durable artifact service; those remain A02/A02-B gates.
- What are archive/retention rules for designs, versions, uploads and quotes?

### WIN-CYC Master Goal checkpoint — 2026-12-04

G1-R5B engineering qualification is complete for the controlled experimental fixtures; factory visual acceptance remains pending. The latest baseline, exact measurements, screenshots, test results and geometry boundaries are recorded in [Master Plan §25.5](WIN-CYC-MASTER-ENHANCEMENT-PLAN.md#255-current-goal-checkpoint--g1-r5b-fixture-qualification) and [the G1 calibration record](../3d-editor/wincyc-g1-calibration.md). No push, deployment, schema change, catalogue write or AI image generation occurred.

The next A02/A02-B implementation step still requires authorized hosted schema/RLS/storage evidence or a current owner-provided export; local database evidence cannot answer the hosted `product_model_formats` discrepancy or prove production policies. A03/A04 intake and imagery remain deferred until bulk product upload and product analysis. Do not bypass either gate. At the latest checked baseline, those dependent workstreams remain stopped while any separately approved work without those dependencies can continue.

### Master Goal continuation — discrete gradient colour rule — 2026-12-04

The D10-approved member-gradient path now uses the existing G1 OKLab interpolation and gamut mapping for discrete per-layer/member colour assignments. The legacy spatial gradient path remains unchanged. Focused tests pass 7/7, the full local unit suite passes 249/249, TypeScript and production build pass, and `git diff --check` is clean. See [Master Plan §25.6](WIN-CYC-MASTER-ENHANCEMENT-PLAN.md#256-goal-continuation--approved-discrete-gradient-colour-rule) for exact files, baseline and remaining E03 acceptance. This does not complete E03: continuous-parameter assignments, preview/apply/cancel, persistence and exact save/reopen replay remain outstanding. No push, deployment, database write or AI image generation occurred.

### Master Goal continuation — editor multi-selection and copied appearance — 2026-12-04

E02 is now partially implemented: modifier selection spans parts, layers and zones; copied part style and direct official-finish/custom-colour assignment both have preview and confirmation. Official/custom batches apply to compatible selected parts, layers and zones in one undo step, with explicit exclusions and custom-colour removal of official finish identity. Generic parameter editing, selection range behavior, and save/reopen qualification remain outstanding. The full local unit suite passes 257/257, TypeScript, targeted ESLint and production build pass, and browser smoke exercised official finish and Pantone custom-colour flows in the local editor. Details and remaining requirements are in [Master Plan §25.8](WIN-CYC-MASTER-ENHANCEMENT-PLAN.md#258-goal-continuation--cross-target-batch-finish-and-colour). No database writes, catalogue writes, pushes or deployments occurred.

### Master Goal continuation — anonymous batch-appearance persistence — 2026-12-04

The anonymous editor's automatic session save and reload was verified in Chromium for both a public official finish and Pantone 185 C custom colour. After each reload, the part properties resolved the saved finish ID or custom HEX, and custom assignment retained no official finish ID. JSON plus `normalizeRecipe` read-back assertions were added to the E02 regression test. This uses sessionStorage only; signed-in `designs.draft_recipe` autosave and named-version reload remain unverified. The complete local suite, typecheck, lint and build were already green for the preceding E02 implementation; see [Master Plan §25.9](WIN-CYC-MASTER-ENHANCEMENT-PLAN.md#259-goal-continuation--anonymous-autosave-and-appearance-reload). The scratch Supabase E2E reset was not run. No database writes, pushes or deployments occurred.

### Master Goal continuation — range selection and layer opacity batch — 2026-12-04

E02 now supports Shift-click range extension inside the part, layer and zone lists, individual removal from the selected-target summary, and reviewed 0–100% opacity edits for visible, unlocked layers. Mixed part/zone targets are clearly excluded from opacity; apply is one undoable recipe transaction. Verification passed: 259/259 local unit tests, targeted ESLint, TypeScript, production build, and actual browser selection/opacity flows with zero page errors. Browser checks used isolated unsaved drafts only. See [Master Plan §25.10](WIN-CYC-MASTER-ENHANCEMENT-PLAN.md#2510-goal-continuation--range-selection-and-layer-opacity-batch-editing--2026-12-04). Signed-in design persistence, other bulk renderer parameters and remaining E02 exclusions still need qualification. No database/catalogue write, push or deployment occurred.

### Master Goal continuation — mixed-target opacity exclusion and stale-target safety — 2026-12-04

Added a regression for unavailable layer targets, duplicate selections, and stale opacity assignments that cannot recreate a removed layer. A focused E02 audit also found finish/custom-colour resolution accepted hidden layers; the resolver now excludes them and the review label is localized as “selected item is hidden.” The mixed appearance test includes visible/hidden text, raster artwork and incompatible groups. Focused tests pass 12/12; the full suite passes 265/265, TypeScript, targeted ESLint, production build, and `git diff --check` all pass. The build retains existing Browserslist, ambiguous Tailwind utility and large-chunk warnings. In Chromium, a new anonymous unsaved draft selected one text layer plus one model part; the opacity review showed 1 eligible layer and 1 excluded part (“opacity applies to layers only”), applied 62%, and produced zero page errors. See [Master Plan §25.14](WIN-CYC-MASTER-ENHANCEMENT-PLAN.md#2514-goal-continuation--mixed-target-opacity-exclusion-and-stale-target-safety--2026-12-04). No database/catalogue write, push or deployment occurred.

### Master Goal continuation — invalidate geometry-bound selection on format switch — 2026-12-04

The product's alternate model can change part IDs while retaining the same recipe. The format-switch path now preserves selected artwork layers but clears part/zone/group selections, transient zone paint state, and copied part-style source/results before loading the new geometry. A focused store test verifies two retained layers and removal of stale geometry targets and clipboard state. Verification passes: focused bulk/store tests 13/13, full local suite 266/266, TypeScript, targeted ESLint, production build, and `git diff --check`. Chromium verification on an actual alternate-format switch remains pending because the local `metal-button` sample exposes only one format. See [Master Plan §25.15](WIN-CYC-MASTER-ENHANCEMENT-PLAN.md#2515-goal-continuation--model-format-selection-boundary--2026-12-04). No database/catalogue write, push or deployment occurred.

### Master Goal continuation — discrete layer-opacity gradient — 2026-12-04

E03 now also has a discrete opacity gradient for selected eligible layers. It uses saved layer-tree order, supports reverse direction, previews each resolved percentage, and writes exact per-layer values in one undoable action. Verification: 259/259 unit tests, focused ESLint, TypeScript, production build, and browser save/reload preserved 20%, 50%, 80% assignments. This does not yet complete E03: exact static colour assignments, multi-parameter combinations and the broader E03 cancellation/identity acceptance remain. Details are in [Master Plan §25.11](WIN-CYC-MASTER-ENHANCEMENT-PLAN.md#2511-goal-continuation--discrete-opacity-gradient-across-layers--2026-12-04). No database/catalogue write, push or deployment occurred.

### Master Goal continuation — combined layer colour and opacity gradient — 2026-12-04

E03 now supports exact per-layer OKLab colour assignments and an optional opacity gradient in the same preview/apply transaction. Preview cancellation leaves the draft unchanged; one Undo restores both properties. Browser verification on three text layers produced and reloaded `#FF0000 / #8C53A2 / #0000FF` and `20% / 50% / 80%` with zero page errors. Focused unit tests, targeted ESLint and TypeScript pass. Full suite/build results are recorded in [Master Plan §25.12](WIN-CYC-MASTER-ENHANCEMENT-PLAN.md#2512-goal-continuation--combined-discrete-layer-colour-and-opacity-gradient--2026-12-04). E03 remains partial pending additional renderer-bound continuous parameters and signed-in/named-version persistence qualification. No database/catalogue writes, push or deployment occurred.

### Master Goal continuation — OKLab tone/saturation gradients and custom provenance — 2026-12-04

The layer gradient UI now offers distinct colour endpoints or one base colour with independently interpolated OKLab lightness and saturation. Both can reverse separately and combine with opacity in one undoable apply. Edited layers have no active official `finish_id`; their tint and source finish provenance are stored separately, and the shared renderer retains the source BRDF only when its material family still matches. Selecting an official finish clears provenance. Actual three-layer rendering and focused tests pass. See [Master Plan §25.13](WIN-CYC-MASTER-ENHANCEMENT-PLAN.md#2513-goal-continuation--oklab-tonesaturation-gradients-and-custom-identity--2026-12-04). Full recipe snapshot pinning was still open at that checkpoint; signed-in named-version replay has since been qualified locally for colour, opacity, provenance and roughness in §§25.25, 25.27 and 25.39. Hosted policy and immutable material revision pinning remain open; no database/catalogue writes, push or deployment occurred.

### Master Goal continuation — E04 format-matched Editor export checkpoint

The actual Editor downloads the selected GLB, OBJ+MTL, or STL family and discloses format limitations and units. Local Chromium round trips verified catalogue OBJ+MTL at 15.00 mm and temporary GLB/STL fixtures at 20.00 mm; a GLB raster/logo export also verified embedded image and alpha. The output is currently a client-generated browser download, not a permanently retained artifact; the full audit status and limits are reconciled in [Master Plan §20 and §25.59](WIN-CYC-MASTER-ENHANCEMENT-PLAN.md#2559-master-goal-continuation--reconcile-e04-export-status-and-remaining-gates). The hosted `product_model_formats` read previously returned HTTP 404 from the schema cache; all 23 inspected catalogue model paths were OBJ at that checkpoint. This is historical read evidence, not current schema verification. No hosted schema/data was changed. Changes remain local to `dev`, not pushed or deployed.

### Master Goal continuation — signed-in exact layer-gradient version replay

The signed-in Editor E2E flow now applies and saves exact two-layer colour/opacity assignments in `designs.draft_recipe`, creates two named revisions, reloads the first revision with the exact per-layer values, and uses Undo to return to the second. The scenario passed in a new isolated Supabase stack with a unique project ID and ports; it did not reset the existing local Supabase project. See [Master Plan §25.25](WIN-CYC-MASTER-ENHANCEMENT-PLAN.md#2525-e02e03-continuation--signed-in-exact-assignment-version-replay). This qualifies the local migration schema only; hosted policy and immutable product/material revision pinning remain behind A02/A02-B evidence.

### Master Goal continuation — hidden/locked batch exclusion and stale review safety

The signed-in Chromium scenario verifies hidden and colour-locked layers are explicitly excluded from bulk opacity, an all-excluded batch cannot apply, and changing the selected targets closes the old review. The same run reconfirmed named-version exact gradient replay and Undo in a uniquely isolated local Supabase project, with no browser console errors. See [Master Plan §25.26](WIN-CYC-MASTER-ENHANCEMENT-PLAN.md#2526-e02-continuation--hiddenlocked-target-exclusion-and-stale-review-safety--2026-12-04). Hosted RLS and revision pinning remain unverified and gated on A02/A02-B evidence.

The earlier appearance-field inventory found no additional safe per-layer material scalar to batch at that time: official finish, custom tint/provenance, layer opacity, discrete colour/opacity gradients and compatible part-style copy were covered. E03 §§25.39–25.41 subsequently added persisted roughness, metalness and dielectric IOR overrides with actual Three.js layer-material bindings and optional discrete gradients. Clearcoat remains bundled in the shared official finish compiler with no independent layer override. The next E02 browser case needs an actual alternate-format row; do not seed catalogue data to simulate one. Broader hosted persistence and immutable revision provenance remain gated on verified A02/A02-B schema and RLS evidence.

E03 provenance replay now passes in Chromium: custom Pantone 185 C clears active CYC identity, retains source finish provenance, survives named-version reload, and keeps Undo functional. The E2E harness supports unique project IDs and separate ports and validates API/DB endpoints before resetting only the newly isolated test DB. Its four config tests and focused 22-test bulk/gradient suites pass. The original local Supabase stack remains offline after the earlier startup/migration seed error; its state is unverified and was not reset. See Master Plan §25.27 for evidence and the incident record.

### Master Goal continuation — authenticated raster asset to Editor GLB export

Signed-in Chromium verified the actual Editor flow: upload a PNG logo, persist its `design_assets` texture record and design recipe reference, export GLB with an embedded image/PBR texture binding, then export OBJ+MTL with a PNG sidecar and `map_Kd` reference. Imported sample geometry measured 15.00 mm; browser console errors: 0. The scenario used only uniquely isolated local Supabase project `wincyc-e04-objtexture-20261204`, then removed its temporary records/files and stopped the stack. Hosted RLS, durable revision-bound outputs and independent third-party viewer re-import remain unverified; OBJ UV texture transforms and cross-viewer PNG alpha behavior have disclosed limits. See [Master Plan §25.28](WIN-CYC-MASTER-ENHANCEMENT-PLAN.md#2528-e04-continuation--authenticated-raster-asset-to-actual-editor-glb-export--2026-12-04). No push/deployment or production data change.

### Master Goal continuation — selected raster layer and clean-preview Q01 audit

The initial paired screenshots and unresolved placement investigation are recorded historically in [Master Plan §25.29](WIN-CYC-MASTER-ENHANCEMENT-PLAN.md#2529-q01-continuation--selected-raster-layer-and-cleanpreview-visual-audit--2026-12-04). A projected-screen diagnostic confirmed repeated Z translation of shared cached raster `PlaneGeometry` as the cause; the geometry now receives the lift once at cache construction. The same signed-in Editor scenario measured the projected raster center 1.20 CSS px from the product front center after correction (was 235.3 px before), and passed at desktop/mobile with no console errors. The open mobile edit panel still overlaps part of the viewport; clean preview removes it. Full findings/evidence are in [Master Plan §25.30](WIN-CYC-MASTER-ENHANCEMENT-PLAN.md#2530-q01-continuation--raster-cachedgeometry-drift-correction--2026-12-04). The isolated disposable test stack was stopped and removed after verification; no hosted/catalogue changes, push or deployment.

### Master Goal continuation — finish picker, Saved Designs and mobile legibility audit

The existing signed-in `finish-picker.mjs` flow exposed a mismatch between its acceptance and `EditorPanel`: the non-metal colour swatches were in a separate card from the renderer-bound colour controls. The implementation now groups them in the same Finish panel. The viewport quick palette reuses existing colour state and passed the 390×844 browser check with immediate canvas change, no backdrop and no console errors. `appearance-printed.mjs` now confirms selecting a layer leaves dimension labels off; selected identity and the explicit guides toggle remain functional. Ordinary appearance Sheets have no backdrop; Paint Group add/edit remains intentionally modal. The opaque 2 px blue part silhouette applies to selected/hovered model parts, while branding layers use separate transform handles. Compare a thinner, lower-contrast part outline on representative models during the next Q01 visual pass. Details and evidence are in [Master Plan §25.31](WIN-CYC-MASTER-ENHANCEMENT-PLAN.md#2531-q01-continuation--signedin-finish-and-saved-designs-browser-acceptance-material-legibility-audit--2026-12-04) and [§25.32](WIN-CYC-MASTER-ENHANCEMENT-PLAN.md#2532-q01-continuation--mobile-quickcolour-control-and-selectionoverlay-audit--2026-12-04). Testing used unique disposable local Supabase projects; the original local project and all hosted data remain untouched.

The Q01 selected-part outline failure and diagnosis are retained as historical evidence in [Master Plan §25.33](WIN-CYC-MASTER-ENHANCEMENT-PLAN.md#2533-q01-continuation--selectedpart-outline-render-discrepancy--2026-12-05). The bounded screen-space correction passes its product and curved-dome fixtures; see [Master Plan §25.34](WIN-CYC-MASTER-ENHANCEMENT-PLAN.md#2534-q01-continuation--depthaware-screenspace-part-selection-outline--2026-12-05). Owner preference is confirmed: selected-part contour must be neutral white, never blue. Later controlled tests in §25.38 supersede the early mobile no-contour finding: visible parts show the subtle white edge at both desktop and mobile sizes; fully occluded parts correctly have no through-surface edge and remain identifiable from the selected row and Properties panel. No contrast-colour outline is approved. Owner visual acceptance of the barely perceptible white treatment remains pending.

### Master Goal continuation — Q01 depth-aware selection outline — 2026-12-05

Replaced the vertex-normal shell with a Three.js r162 `OutlinePass` target and transparent overlay after the ordinary Editor render. It outlines hovered/single/multi/group part selection, discards screen-space edge fragments classified as hidden by scene depth, and keeps selected material colors stable. The contour is neutral white, 1 px, low strength and no glow. The final isolated Chromium E2E passes on a product OBJ and curved dome; selection persists and there are no browser errors. Desktop model-crop comparison shows low mean channel deltas (Polo 6.04; dome 2.95) and material sample deltas 0–1. At 390×844 the dome contour is only just detectable (max channel delta 3), while the pale Polo product contour is not detected. Owner preference is confirmed: white, never blue. On pale surfaces, selected-row/Properties cues remain primary; no contrast-color outline is authorized. Qualify these cues on dark metal, pale enamel and white rubber at desktop and mobile sizes before recording visual acceptance. Frame samples are short desktop-hosted viewport diagnostics, not mobile GPU qualification. `tsc --noEmit`, targeted ESLint, `npm run build` and `git diff --check` pass; the build emits existing stale Browserslist, ambiguous Tailwind utility, and >500 KB chunk warnings. Evidence is under `/Users/a1234/.codex/visualizations/2026/12/05/wincyc-editor-guide-audit/r03-soft-white/`. Details and remaining gaps are in Master Plan §25.34. No production data, remote branch or deployment was changed.

### Master Goal continuation — OBJ/MTL alpha sidecar correction

The OBJ exporter now writes transparent raster artwork as opaque diffuse RGB plus a separate grayscale MTL `map_d` PNG, fixing black transparent pixels in Three.js r162 imports. Unit tests pass 13/13; signed-in Editor GLB and OBJ+MTL downloads pass in an isolated local stack; Chromium renders the logo transparency correctly and preserves the opaque centre pixel. TypeScript, targeted ESLint and production build pass. The signed-in scenario verifies GLB `alphaMode: BLEND`, alpha pixels in its embedded PNG, GLTFLoader re-import, recipe-to-world placement retention, and visible logo pixels on the actual re-imported product. On the tested button fixture, the planar logo bridges a centre depression with a measured 1.386 mm centre clearance; product surface-contact acceptance remains open. Other viewers and PBR/UV-transform fidelity remain open. See [Master Plan §25.35](WIN-CYC-MASTER-ENHANCEMENT-PLAN.md#2535-e04-continuation--independent-objmtl-roundtrip-and-alpha-compositing--2026-12-05) and [§25.36](WIN-CYC-MASTER-ENHANCEMENT-PLAN.md#2536-e04-continuation--glb-re-import-and-transparency-rendering--2026-12-05).

### Master Goal continuation — GLB alpha re-import render

The signed-in Editor export scenario reloads the downloaded GLB in a separate Chromium page with Three.js r162 `GLTFLoader`, verifies embedded alpha compositing, and compares actual product renders with and without the re-imported logo mesh. UV bounds and logo position/size match the saved recipe; the fixture reveals a 1.386 mm centre clearance where the planar logo bridges a recessed button face. Surface-contact acceptance and non-Three.js viewer parity remain open. Screenshots are in `/Users/a1234/.codex/visualizations/2026/12/05/wincyc-obj-mtl-roundtrip/`. Details: [Master Plan §25.36](WIN-CYC-MASTER-ENHANCEMENT-PLAN.md#2536-e04-continuation--glb-re-import-and-transparency-rendering--2026-12-05).

### Master Goal continuation — Q01 white outline material qualification

The owner confirmed white selection edges, never blue. The earlier mobile captures selected a fully occluded internal mesh, so their missing contour was expected depth-aware behavior, not a mobile rendering defect. Native-resolution mask and 2 px mobile experiments were reverted. This initial result is superseded by the visible-part qualification and root-cause evidence in [Master Plan §25.38](WIN-CYC-MASTER-ENHANCEMENT-PLAN.md#2538-q01-continuation--visiblepart-selection-and-mobile-white-contour--2026-12-05): the 1 px low-strength white edge is detected on desktop and mobile for Gun Metal, White Enamel and Rubber White without changing material pixels. Fully hidden parts are indicated through the selected row and Properties panel. Visual approval remains pending.

### Master Goal continuation — renderer-bound roughness editing and discrete layer gradient — 2026-12-05

The selected-layer Properties panel now edits a clamped roughness override on branding layers with a supported assigned material. Bulk layer gradients can combine exact colour/tone/saturation assignments and opacity with a discrete roughness gradient, preview per-target values/exclusions, and apply as one undoable recipe change. The source finish is retained as provenance while an edited layer has no active factory CYC identity. Signed-in Chromium verified autosave, named-version reload, Undo/Redo and actual viewport response; the controlled same-camera comparison changed 6,230 pixels (maximum channel delta 10). Seven focused roughness tests pass; full local suite 293/293, TypeScript, focused ESLint and production build passed. See [Master Plan §25.39](WIN-CYC-MASTER-ENHANCEMENT-PLAN.md#2539-e03-continuation--rendererbound-roughness-editing-and-discrete-crosslayer-gradient--20261205). Remaining: roughness currently excludes parts/zones/unassigned materials; material values still resolve from current catalogue rows rather than immutable revisions; hosted RLS and policy remain unverified. No database/catalogue mutation, commit, push or deployment occurred.

### Master Goal continuation — renderer-bound metalness edit and gradient — 2026-12-05

E03 now also exposes metalness for material-bearing branding layers and allows a discrete metalness gradient in the same one-step appearance edit with colour, opacity and roughness. The layer material's Three.js `MeshPhysicalMaterial.metalness` is updated directly; custom values clear active CYC identity and retain source provenance. Ten focused tests and the 296-test full local unit suite pass; TypeScript, focused ESLint and production build pass. Signed-in Chromium verified exact save/version reload/Undo and no console errors. A fixed-camera low/high metalness comparison changed 8,122 pixels (max channel delta 43; mean 11.53). Details: [Master Plan §25.40](WIN-CYC-MASTER-ENHANCEMENT-PLAN.md#2540-e03-continuation--rendererbound-metalness-editing-and-discrete-crosslayer-gradient--2026-12-05). Metalness remains limited to supported assigned branding layers; immutable material revisions and hosted persistence/security remain open. The isolated test stack was stopped and removed; no database/catalogue mutation, commit, push or deployment occurred.

### Master Goal continuation — dielectric IOR editor and gradient — 2026-12-05

E03 adds a dimensionless IOR control for supported dielectric branding layers and an optional discrete IOR gradient, combined with colour, opacity, roughness and metalness in one undoable edit. Conductors are explicitly excluded because changing dielectric IOR has no effective renderer binding for them. Fourteen focused material tests, the 301-test full suite, TypeScript, ESLint, build and signed-in browser save/version reload/Undo flow pass with zero console errors. Fixed-camera IOR 1.0/1.1 versus 2.2/2.333 changed 8,111 pixels (max channel delta 26; mean 9.006). Evidence and limitations: [Master Plan §25.41](WIN-CYC-MASTER-ENHANCEMENT-PLAN.md#2541-e03-continuation--dielectric-ior-editing-and-discrete-crosslayer-gradient--2026-12-05). No schema/catalogue/product changes, push or deployment.

### Master Goal continuation — renderer-bound clearcoat editing and discrete gradients — 2026-12-05

Branding layers with an assigned supported material now expose clearcoat amount and clearcoat roughness, with coat roughness hidden while clearcoat is zero. Both use the existing version-3 recipe, preserve source-finish provenance while clearing active CYC identity, and bind to the layer's Three.js `MeshPhysicalMaterial`. Multi-select review supports independent discrete gradients and applies them in one undoable change. Focused tests pass 17/17, full local unit suite 304/304; TypeScript, targeted ESLint, scenario syntax, diff check and production build pass. Signed-in Chromium verified actual pixel changes (clearcoat 8,000 changed pixels/max delta 11; coat roughness 6,398/max delta 5), exact named-version persistence, and single-layer autosave/Undo/Redo. The full two-version scenario now passes: V1 clearcoat 0.2/0.8 reloads exactly after V2 changes the second layer to 0.6; Undo returns to V2 and another V1 reload remains exact. Its test page disables smooth document scrolling to avoid a Playwright scroll-action timeout; production scrolling is unchanged. Evidence and detailed limits: [Master Plan §25.42](WIN-CYC-MASTER-ENHANCEMENT-PLAN.md#2542-e03-continuation--rendererbound-clearcoat-editing-and-discrete-layer-gradients--2026-12-05). No schema/catalogue/product changes, commit, push or deployment.

### Master Goal continuation — white selection contour material/mobile qualification — 2026-12-05

Actual Editor Chromium verified the neutral-white selected-part contour on dark metal, pale pearl/enamel and white rubber, plus the curved dome, at desktop and 390×844. The contour changed 913/1,523/1,723 model-crop pixels for the three material fixtures at desktop and 642/837/911 at mobile (maximum channel delta 3); curved dome desktop/mobile changed 1,296/763 pixels. Material sample delta was 0, part selection persisted when guides were toggled, and console errors were 0. Screenshot evidence is in `/Users/a1234/.codex/visualizations/2026/12/05/wincyc-selection-outline-material-acceptance/`; detailed method/limits are in [Master Plan §25.43](WIN-CYC-MASTER-ENHANCEMENT-PLAN.md#2543-q01-continuation--white-selection-contour-across-materials-and-mobile--2026-12-05). Owner visual acceptance remains pending. Mobile screenshots also show the floating Properties card overlaps part of the viewport without dimming or blur; audit this mobile panel state next. Isolated test stack removed; no source/material/catalogue/schema/publish change.

### Master Goal continuation — Q01 white-only selection cues and mobile preview access audit

Owner confirms white selection edges and rejects blue. Source audit found the selected appearance palette icon still uses `text-blue-600`; the mobile `SelectionAppearancePanel` floats over the model, while both audited finish pickers use a bottom sheet up to 58dvh with overlays disabled. The shared Sheet primitive defaults to a black overlay, so other callers still require audit. Recommended next change: make the icon neutral, keep the verified low-strength white contour unchanged, and place mobile selection/material controls so the model remains visible with immediate feedback and no dim/blur. Details and acceptance evidence are in Master Plan §25.43. Documentation only in this checkpoint; no application source was changed.

### Master Goal continuation — Q01 mobile selected-object editing and white-only cues — 2026-12-05

On mobile, selecting an object now routes editing to the existing Properties bottom dock and hides the floating viewport card. Auto-routing happens once per selected object or mobile breakpoint transition, so a manually chosen Layers tab remains stable; focused text inputs are not interrupted. The selected palette icon is neutral, while the verified low-strength white outline is unchanged. Final signed-in Chromium passed all four desktop/mobile outline fixtures; 390×844 confirms no floating card while guides are off or on, Properties selection retained, at least 200 CSS px of viewport, and zero console errors. A focused browser regression also switches back to Layers and adds a text layer, confirming the inline input keeps focus. Contour measurements remain unchanged (desktop 913/1,523/1,723/1,296; mobile 642/837/911/763; max delta 3; material sample delta 0). Evidence: `/Users/a1234/.codex/visualizations/2026/12/06/wincyc-q01-mobile-selection/`. TypeScript, focused ESLint, scenario syntax, diff check and production build pass. Editor finish-picker Sheets explicitly disable their overlays; Paint Group edit remains an intentional modal and shared Sheet/Dialog defaults can dim. App-wide modal paths and mobile product/Trim Library carousel pickers remain open. Details: Master Plan §25.44. No schema/catalogue changes, commit, push or deployment.

### Master Goal continuation — product and Trim Library mobile colour picker — 2026-12-05

On the shared Product Detail route, the mobile 3D preview is now a compact 16:9 sticky stage with its inline colour/finish panel fixed below and independently scrollable within the remaining viewport. This keeps the model visible while users browse swatches or enter a custom HEX; no modal backdrop is added. Signed-in Chromium passed public Product and Trim Library flows at 320, 390 and 430 px and desktop at 1440 px: immediate canvas updates, no panel/model overlap, and no console errors. The test verifies the staged product fields and original colour rows are restored exactly. Screenshots and measurements: Master Plan §25.45. TypeScript, focused ESLint, E2E syntax, diff check and production build pass. Q01 remains PARTIAL pending owner visual acceptance, broader device/product qualification and the app-wide modal audit.

### Master Goal continuation — Editor backdrop and white selection-colour audit — 2026-12-05

The Editor finish Sheets and custom colour picker are non-dimming; quick colour is a Popover; no Editor `backdrop-blur` or `filter: blur()` was found. The one confirmed viewport dimmer is Create/Edit Paint Group: its modal `DialogContent` mounts the shared black 80% Dialog overlay. Recommendation is a non-dimming inspector using the current form, keeping selection context visible while preserving Save/Cancel and keyboard behavior. The selected-part contour remains low-strength white with no blue contour or glow. Source paths, modal inventory and limits: Master Plan §25.46. No code changed in this audit; implementation of the Paint Group panel should follow owner direction.

### Master Goal continuation — E02/E03 capability matrix reconciliation — 2026-12-05

Reconciled the gap matrix with the verified §25.39–§25.42 implementation. Eligible material-assigned branding layers already support renderer-bound, undoable, discrete gradients for colour/tone/saturation, opacity, roughness, metalness, dielectric IOR, clearcoat and clearcoat roughness, with local signed-in named-version replay. D10's `capacity` term is resolved as opacity; layer opacity is implemented. Per-part/per-zone roughness and metalness are single-target controls (§25.47) and support discrete bulk gradients through the same recipe/shader path (§25.48). Whole-model and scoped part/zone opacity are implemented (§§25.51–25.52); part/zone IOR and clearcoat are renderer-bound and browser-verified (§§25.53–25.54). The plan no longer incorrectly classifies completed layer parameter controls as wholly outstanding. Hosted persistence/RLS, topology-stable alternative-format targets and wider device acceptance remain open.

### Master Goal continuation — part/zone renderer-bound roughness and metalness — 2026-12-05

`ScopedMaterialOverrides` exposes renderer-bound roughness and metalness in Properties for a selected part or explicit zone with an assigned supported finish/custom material. The earlier imported-only browser evidence remains recorded in Master Plan §25.47. Follow-up isolated signed-in Chromium verification now stages an OBJ+MTL model on a sample product row in a disposable local Supabase project and confirms saved part and explicit-zone overrides reload from the design recipe; official/custom identity, provenance, Undo/Redo and re-selection are covered. Zone roughness 5→95 changed 95,928 canvas pixels (maximum channel delta 133); browser console errors: 0. `OBJ + MTL` is confirmed in the saved model selector. The test stack, staged product/model and design were restored/removed. Screenshot evidence and limitations are in Master Plan §25.47. Part/zone bulk scalar gradients, hosted RLS/persistence and alternate-format topology replay remain open.

### Master Goal continuation — discrete part/zone roughness and metalness gradients

The mixed-selection panel now previews and atomically applies independent, linearly interpolated roughness and metalness values to material-assigned selected parts and zones, using selection order and independent reversal. Unsupported, hidden, locked, unassigned, stale and duplicate underlying assignments are reviewed explicitly. Custom edits clear active CYC identity while retaining source finish provenance. The saved catalogue-backed OBJ+MTL browser scenario verifies exact part values, signed-in save/reload and Undo/Redo; a controlled canvas comparison changed 103,101 pixels (maximum channel delta 235), with zero browser console errors. Captures: `/Users/a1234/.codex/visualizations/2026/12/06/wincyc-saved-part-zone-overrides/part-zone-gradient-before.png` and `part-zone-gradient-after.png`. Focused scoped tests pass 16/16; full local suite 311/311, TypeScript, targeted ESLint and production build pass. Details and remaining gates: Master Plan §25.48. Hosted RLS, alternate-format topology replay and broader device qualification remain open. No production data, schema, commit, push or deployment changed.

### Master Goal continuation — alternate-format region identity audit — 2026-12-05

At this audit checkpoint, both primary and alternate upload flows removed replaced assets. Later work superseded that lifecycle finding: §§25.79 and 25.97 retain primary and alternate model bytes, and §§25.80–25.82 add snapshot-v2 verified replay for retained paths and OBJ sidecars. Format-specific selection IDs are still not immutable-revision scoped. The source findings below are historical; current reconciled status is in Master Plan §§11, 15 and 25.49.

At this historical checkpoint, the editor cleared geometry selections on format change, retained artwork-layer selection and suppressed primary part/zone assignments on alternate geometry. Returning to the unchanged primary asset restored its recipe assignments. Alternate GLB regions were not yet selectable/editable, and both primary and alternate upload flows deleted prior assets. Subsequent work added alternate region selection/isolation (§25.88) and retained primary/alternate bytes (§§25.79, 25.97); revision-scoped asset/region identity and reference-aware cleanup remain gated on the A02-B hosted schema and storage authorization contract. Source trace and recommended contract: [Master Plan §25.49](WIN-CYC-MASTER-ENHANCEMENT-PLAN.md#2549-e01e02-continuation--modelformat-region-identity-and-appearance-replay-audit--2026-12-05).

### Master Goal continuation — opacity capability audit — 2026-12-05

At audit time, opacity was renderer-bound for branding layers only; the subsequent scoped part/zone work is recorded below. Zone alpha still changes blend/depth behavior for a full mesh, so overlapping and self-occluding zones need additional geometry qualification. Details: [Master Plan §25.50](WIN-CYC-MASTER-ENHANCEMENT-PLAN.md#2550-e02e03-continuation--opacity-capability-trace--2026-12-05) and §25.51.


### Master Goal continuation — scoped part and zone opacity — 2026-12-05

Part and explicit-zone opacity now use the existing recipe and shared Three.js zone shader. Properties exposes opacity, bulk selection can apply a discrete opacity gradient, custom edits clear active CYC identity while retaining source provenance, and opacity participates in undoable history. Signed-in Chromium against a disposable local OBJ+MTL fixture verified saved part/zone reload, Undo/Redo, bulk gradient and explicit exporter loss warnings. Part opacity 100→45 changed 154,882 pixels (max channel delta 90); zone opacity 100→35 changed 95,947 pixels (max delta 66); console errors: 0. Focused tests 18/18 and full local suite 314/314 pass; TypeScript, targeted ESLint, E2E syntax check, build and diff check pass. Evidence: `/Users/a1234/.codex/visualizations/2026/12/05/wincyc-opacity-scoped/`. A second signed-in Chromium fixture verifies overlapping and self-occluding curved zones on nested closed spheres: outer opacity 100→20 changed 84,536 pixels (max 200), and centre RGB moved from (251, 99, 97) to (127, 102, 220), showing the inner surface through the shell. The later plane zone reported one overlap pair; its 60→25 opacity change affected 38,908 pixels (max 85), and orbit changed 135,919 pixels (max 102); console errors: 0. Captures: `/Users/a1234/.codex/visualizations/2026/12/05/wincyc-zone-opacity-overlap/`. These fixtures qualify one two-sphere setup, not arbitrary complex geometry. Whole-model opacity is implemented in the follow-up below; shader zone appearance is not exported. The isolated local Supabase stack and scratch copy were stopped and removed. No production data, schema, commit, push or deployment changed. The 14-test exporter-fidelity suite additionally verifies STL geometry-only disclosure, OBJ/MTL `d 1`, GLB standard alpha 1, and shader-zone loss warnings for both material formats. This confirms explicit loss reporting, not post-export visual parity. A signed-in Chromium scenario now verifies those disclosures in the actual Editor and downloads each format: `zone.obj.zip`, `zone.stl`, and `zone.glb`; all expected warnings appeared and console errors were 0. Captures are `/Users/a1234/.codex/visualizations/2026/12/05/wincyc-export-opacity-ui/`. The local test reapplies the same zone after each local file import because temporary local-model mode starts a clean recipe. Whole-model/base opacity follow-up is recorded below and in [Master Plan §25.52](WIN-CYC-MASTER-ENHANCEMENT-PLAN.md#2552-e02e03-continuation--wholemodel-opacity--2026-12-05).


### Master Goal continuation — whole-model opacity

The global Editor appearance panel now controls recipe-backed opacity for the complete product model through the shared renderer. The value multiplies authored MTL alpha, remains independent of artwork layers, participates in autosave/reload and Undo/Redo, and is exported as standard alpha in OBJ/MTL and GLB. STL stays geometry-only with the existing loss warning. Signed-in Chromium verified a saved OBJ+MTL product: 100→45 opacity changed 138,747 canvas pixels (maximum channel delta 203), with zero console errors; exact save/reload plus Undo/Redo passed. Focused model/export tests pass 22/22, the full unit suite 316/316, TypeScript and focused ESLint pass. Evidence: `/Users/a1234/.codex/visualizations/2026/12/05/wincyc-base-opacity/`. Zone alpha remains shader-only; complex zone compositing, hosted RLS, model-revision topology replay and export/re-import parity remain open. Full record: [Master Plan §25.52](WIN-CYC-MASTER-ENHANCEMENT-PLAN.md#2552-e02e03-continuation--wholemodel-opacity--2026-12-05).


### Master Goal continuation — part/zone dielectric IOR rendering correction

Fixed the default dielectric path in the shared Three.js r162 zone shader. Previously the IOR-driven Fresnel F0 recalculation ran only when `USE_SPECULAR` was defined, but r162 omits that macro for its default dielectric material. The shader now uses default unit specular tint/intensity, honors explicit specular colour/intensity maps when present, and recalculates F0 in either case. Focused scoped-colour/zone tests pass 26/26, TypeScript passes, and the signed-in saved design browser scenario passes with 0 console errors. On a curved OBJ+MTL dielectric zone at fixed camera/studio/exposure, IOR 1.0→2.3 changes 26,365/894,240 pixels above a 2-channel threshold (max delta 44). Saved zone recipe, provenance, Undo/Redo and existing bulk operations pass. Captures: `/Users/a1234/.codex/visualizations/2026/12/05/wincyc-zone-ior/zone-ior-1-0.png` and `zone-ior-2-3.png`. Full details and limitations: Master Plan §25.53. Local E2E stack stopped and scratch stack removed. No schema/catalogue/production changes, commit, push or deployment.

**Next eligible task:** the generic part outline and zone preview now use the approved subtle white treatment (§§25.34 and 25.55). Continue Q01's remaining app-wide modal/backdrop and mobile/editor usability audit without introducing dimming or blur to ordinary editing panels. In parallel, continue dependency-ready material/editor work; hosted RLS, immutable asset/material revisions and deferred bulk-product intake remain gated by their documented evidence prerequisites.

**Superseded Q01 note (2026-12-07):** the owner-approved Paint Group non-dimming panel was implemented and qualified in Master Plan §25.116. Current Editor source reconciliation in §25.120 confirms that all active Editor modal-like panels are overlay-free and both `ColourPalette` callsites use inline custom colour. Q01 still requires physical-device/owner visual review and integrated catalogue-to-Studio acceptance; this closes only the local Editor backdrop-source audit. Material & Finish Lab remains partial: eight recipes are digital approximations, general curved-product mapping and factory visual acceptance remain open.

### Master Goal continuation — scoped part/zone clearcoat

Part and explicit-zone clearcoat and coat roughness now bind through the shared Three.js r162 shader, preserve source-finish provenance, and participate in existing recipe save/history. Coat roughness is only exposed when clearcoat is positive. On a curved OBJ+MTL zone fixture, clearcoat 0→1 changed 22,533 pixels (max channel delta 66); coat roughness 5→95 changed 11,531 pixels (max 69). Browser scenario passed saved recipe/reload/Undo/Redo and export-loss warning with zero console errors. Focused tests: 20/20; full suite: 319/319; TypeScript, targeted ESLint and production build pass. Evidence: `/Users/a1234/.codex/visualizations/2026/12/05/wincyc-zone-clearcoat/`. Detailed record: Master Plan §25.54. No schema/catalogue/production changes, commit, push or deployment; local E2E stack and scratch project stopped and removed.

Selection-colour source trace: generic viewport selection remains white (strength 0.25, thickness 1, no glow, hidden edges suppressed); four Chromium fixtures across dark metal, pale enamel, white rubber and curved dome measured 913–1,723 desktop and 642–911 mobile changed pixels (maximum channel delta 3), no sampled material change, retained selection and 0 console errors. Its evidence is `/Users/a1234/.codex/visualizations/2026/12/05/wincyc-selection-outline-white/`. The blue zone face mask and blue plane controls have since been replaced with the low-alpha white preview, 1 px restrained white boundary/connector, neutral handle, and neutral active controls (§25.55); all plane/group/paint zone flow checks pass. Preview on/off captures: `/Users/a1234/.codex/visualizations/2026/12/05/wincyc-zone-preview-white/`. `PartRow` hover styling remains a separate list cue and was not changed. Local E2E stack and scratch project stopped and removed.

### Master Goal continuation — white zone selection preview

Changed the temporary zone mask to white at 12% alpha, its 1 px plane boundary to 55% opacity, connector to 32%, and plane handle/active controls to neutral styles. Updated EN, Traditional Chinese and Simplified Chinese guidance. The signed-in local Chromium `zones.mjs` scenario passes plane, grouped-part, painted-zone, finish-rendering, overlap and saved-recipe checks with 0 browser errors; the model crop changes 57,818 pixels (max channel delta 237) when the preview toggles. TypeScript, targeted ESLint, production build and diff checks pass. Visual evidence: `/Users/a1234/.codex/visualizations/2026/12/05/wincyc-zone-preview-white/`. Limit: detailed preview screenshot is a gold/nickel plane split; white-on-white can be difficult to see, and the owner rejects contrast-colour outlines. Full scope: Master Plan §25.55. No schema/catalogue/production change, commit, push or deployment; local test stack stopped and scratch copy removed.

### Master Goal continuation — Paint Group modal backdrop measurement — 2026-12-05

Signed-in Chromium verified the Create Paint Group dialog uses a fixed `rgba(0, 0, 0, 0.8)` overlay, with no blur. Average viewport luminance outside the dialog fell from 229.9 to 46.4 (20.2% remaining); Escape closed the dialog and restored the unobscured page; browser console errors: 0. Captures: `/Users/a1234/.codex/visualizations/2026/12/05/wincyc-paint-group-backdrop/`. This is the confirmed cause of the dark-background UX concern; converting this modal to a non-dimming inspector is recommended but not implemented pending owner direction. Full details: Master Plan §25.56. No app behavior/schema/catalogue/production data changed; no commit, push or deployment.

The follow-up source inventory covers every Editor dialog/sheet/popover callsite: only Paint Group uses an active modal Dialog; both Editor ColourPalette callers use inline custom input; all four finish-picker Sheets disable modal mode and their overlays; quick colour is a Popover and zone creation stays inside the viewport. No Editor AlertDialog/Drawer exists. This closes the Editor-specific source inventory; non-Editor site dialogs are outside this finding. Details: Master Plan §25.56.

### Master Goal continuation — part/zone IOR and clearcoat gradients — 2026-12-05

Extended the existing discrete scoped-material gradient editor through the same recipe/store and shared zone renderer to dielectric IOR, clearcoat and clearcoat roughness. IOR controls are shown only when every eligible selected material is dielectric; coat roughness is shown only when every eligible target already has active clearcoat. The review lists per-target assignments. These edits clear the active CYC identity while retaining source finish provenance and form one undoable transaction. No continuous spatial surface gradient or second material engine was added.

Focused scoped-colour tests pass 22/22; TypeScript, targeted ESLint, production build and `git diff --check` pass. Signed-in Chromium against a separately identified local E2E project passed the saved OBJ+MTL part/zone material scenario with 0 console errors. It verified preview/apply, an 84,498-pixel render change (maximum channel delta 61), exact recipe read-back, Undo/Redo, reload, and IOR/Clearcoat/coat-roughness assignments on two parts. Existing isolated zone tests in the same scenario continue to show actual renderer deltas for IOR (26,365 pixels, max 44), clearcoat (22,531, max 66) and coat roughness (11,529, max 69). Evidence: `/Users/a1234/.codex/visualizations/2026/12/05/wincyc-scoped-gradients/`.

**Local test database incident:** the first E2E bootstrap was mistakenly invoked without the isolation environment variables even though `e2e:up` calls `supabase db reset`. That recreated the repository-default local Supabase project (`otkuqwpsgxzlaxbclbfi`) and its local test data; the stack was then stopped. No hosted or production database was contacted. The successful browser run used an explicit unique project ID and non-overlapping ports; its disposable stack and scratch copy were stopped and removed afterward. Do not run `e2e:up` without explicit isolation variables. This test execution did not alter the application database schema, catalogue records or production configuration; no commit, push or deployment occurred.

Full scope and limits: Master Plan §25.57. E03 and the Master Goal remain PARTIAL/ACTIVE pending immutable material revision pinning, hosted RLS/security evidence, continuous-surface gradient decisions and broader mixed-target/device acceptance.

### Master Goal continuation — fail-closed local E2E database isolation

Hardened the local E2E lifecycle after the setup incident: `prepare`, `start`, and `stop` now require an explicit unique `E2E_PROJECT_ID` and validated `E2E_PORT_BASE`; config/project and actual API/DB ports must match before reset; scratch paths must be project-specific and under the OS temporary directory; `run.mjs` validates the active stack before creating a test user. The full suite allocates a unique project, ports and scratch path and prints the exact teardown command. Updated the E2E README with mandatory manual commands. No database stack was started or reset for this hardening.

`stack-config` and scoped material unit suites pass 27/27; the full local unit suite passes 322/322. TypeScript, Node/shell syntax checks, targeted ESLint, production build and `git diff --check` pass. A deliberate `e2e:up` invocation with all isolation variables unset now exits before creating its scratch directory or contacting Supabase. The project-default local stack and disposable E2E stack are stopped; no hosted or production access occurred. The complete guard is in `scripts/e2e-local/lib/stack-config.mjs`, `scripts/e2e-local/lib/stack.mjs`, `scripts/e2e-local/run.mjs`, `scripts/e2e-local/suite.sh` and `scripts/e2e-local/README.md`.

### Master Goal continuation — E04 export status and Q01 checkpoint reconciliation

The AUD-11 candidate table was stale relative to later Editor work. Current `exportScene.ts` and `EditorViewport.tsx` implement client-side format-matched GLB, OBJ+MTL ZIP, and binary STL downloads. The focused exporter regression suite passes 15/15, covering millimetre/metre conversion, standard material serialization, unsupported shader/zone warnings, whole-model opacity, raster map/opacity sidecars, artwork geometry and STL's geometry-only limitation. Existing recorded browser evidence in §§25.24 and 25.28 covers catalogue OBJ+MTL/GLB fixture export and GLB embedded transparent raster re-import; it does not establish third-party viewer parity.

The matrix marks the three model formats PARTIALLY_IMPLEMENTED. The export is a browser Blob revoked after download, not permanent storage. Editor routes have no shared role wrapper: `/designer-studio/editor/new` supports an anonymous local draft, whereas `EditorDesignPage` requires a session before reading a saved design; the export button itself has no separate role check. This source trace does not prove all-role authorization for saved designs, so that remains unqualified. No durable artifact ID or pinned product/material revision exists; a current-viewport PNG/JPEG screen capture was added later (§25.87), but fixed-scene PNG/JPEG/PDF rendering and authorized editable-recipe download remain absent. STL cannot preserve appearance. Q01's later §§25.43–25.46 supersede the stale §25.58 next-action description: the blue palette icon and mobile floating selection card were corrected and tested; product/Trim Library mobile live colour controls were qualified at the recorded widths; the Editor source inventory confirms Paint Group create/edit remains its only active page-dimming modal. That workflow redesign remains a documented recommendation and needs owner approval before behavior changes. Broad model/device and visual acceptance remain pending.

This reconciliation changed documentation only. `node --test scripts/e2e-local/unit/three-exporter-fidelity.test.mjs` passes 15/15. No application code, database, catalogue, production data, commit, push or deployment changed. The E2E harness is not started; its prior reset incident and fail-closed guard remain in force.

**Exact next action:** continue non-database E04 acceptance by reviewing whether the existing captured GLB/OBJ/STL evidence is sufficient for an owner-selected consumer viewer. No such target is recorded, so do not claim cross-viewer acceptance or alter exports to guess at compatibility. In parallel, continue source/test work that does not need hosted schema, persistent artifact storage, catalogue changes, or a database reset. Do not redesign Paint Group or start/reset a database without the required approval and isolation evidence.

### Master Goal continuation — six-parameter scoped gradient history regression

The actual part/zone gradient supports opacity, roughness, metalness, dielectric IOR, clearcoat and clearcoat roughness. Strengthened its existing unit regression to check every parameter on both selected targets through one apply, Undo and Redo, including restoration of official identity. `node --test scripts/e2e-local/unit/scoped-colour.test.mjs` passes 22/22 and `git diff --check` passes. No application behavior or database changed; browser rendering and saved-design evidence remain those recorded in §§25.48 and 25.57. Details: Master Plan §25.60. E02/E03 remain partial; hosted RLS, immutable revisions, cross-format topology, broader device geometry, and visual acceptance remain open.

### Master Goal continuation — D14 backend role-template contract

Expanded the approved D14 role definitions into default capability boundaries for Platform Admin, Catalogue Admin, Catalogue Editor, Sales, Technical Reviewer, Brand Owner/Manager, Customer/Designer and Guest. Source review confirms current `catalogue_editors` and `designer_staff` are binary user grants; existing `user_is_designer_staff()` policies cannot separate Sales from technical review or assigned-case access. The matrix in Master Plan §19 / §25.61 is a target contract, not current implementation. Schema/RLS changes remain gated on authorized hosted evidence and reviewed migrations; no database or application behavior changed.

### Master Goal continuation — D14 allow/deny acceptance contract

Reconciled the earlier AUD-10 actor table with the owner-approved least-privilege role templates and removed stale unresolved wording. Added 13 synthetic two-brand authorization cases to `WIN-CYC-A02-A02B-CONTRACT.md` covering library/source access, customer ownership and shares, catalogue capabilities, Sales queue/assigned cases, technical review, Platform Admin, revocation, direct/range storage reads and cache isolation. The cases are an acceptance contract only; hosted/local policy mapping and execution remain pending. No application, schema, grant or data changes. Verification: `git diff --check` passes. See Master Plan §25.61.

### Master Goal continuation — assigned-scope CMS preview contract

The pure A02-B product-asset resolver previously let a global `catalogueEditor` boolean preview any product. It now requires server-derived assigned product or brand scope for Catalogue Editor preview, while retaining an explicit Super Admin path. Non-staff scope claims are rejected. The resolver remains an unconnected fixture; this is not production authorization and does not replace RLS/storage controls. Focused resolver tests pass 11/11, `tsc --noEmit`, production build and `git diff --check` pass. No database or hosted state changed. See Master Plan §25.62.

### Master Goal continuation — dependent scoped material gradient eligibility

Part/zone IOR and clearcoat-roughness availability now account for planned metalness/clearcoat gradients in the same operation. This permits a combined edit where at least two selected targets become dielectric or remain coated, while suppressing inapplicable or empty apply paths. Focused scoped-colour tests pass 22/22; TypeScript, targeted ESLint, production build and `git diff --check` pass. A live browser/save-reload check remains pending an explicitly isolated test database. No schema, catalogue, production data or hosted state changed. See Master Plan §25.63.

### Master Goal continuation — selection-scoped layer and zone appearance copy

Corrected layer style copy from “all other layers” to an explicit review/apply on selected, visible, unlocked layers only. Added type-specific zone-to-zone appearance copy with preview and exclusions; copied zone appearance does not overwrite zone geometry. Both apply as one undoable edit. Focused bulk-appearance tests pass 17/17, plus TypeScript, targeted ESLint, production build and `git diff --check`. Anonymous Chromium on the actual Editor with fixture API/model interception verified 3 layer opacities (40/65/80), selected two, preview eligible=1, copied opacity 40 to the selected target, and left the unselected layer at 80; no console errors. Screenshot: `/Users/a1234/.codex/visualizations/2026/12/05/wincyc-selected-export/layer-copy-review.png`. Saved-design read-back remains pending isolated DB authorization; no DB/schema, production data or hosted state changed. See Master Plan §25.64.

### Master Goal continuation — selected part and artwork export

Added a full-design/selected-content scope to the Editor's GLB, OBJ+MTL and STL download flow. Selected model parts and branding layers are filtered by their runtime part/layer identity; empty selections and selections containing zones or Paint Groups cannot trigger a partial or misleading export. GLB unit conversion and live scene isolation are covered by focused regression tests. `node --test scripts/e2e-local/unit/three-exporter-fidelity.test.mjs` passes 18/18; `tsc --noEmit`, targeted ESLint, production build and `git diff --check` pass. Anonymous Chromium smokes used the actual Editor route with mocked REST/auth and intercepted fixture storage. On the 33-group Polo OBJ, one selected part downloaded as OBJ with 1 object/26,640 vertices, versus 33 objects/72,777 vertices for the full design. A selected text layer exported 4 generated artwork meshes and no product-part meshes. Both runs had zero browser console errors. Screenshots: `/Users/a1234/.codex/visualizations/2026/12/05/wincyc-selected-export/multipart-selected-scope.png` and `/Users/a1234/.codex/visualizations/2026/12/05/wincyc-selected-export/artwork-layer-selected-scope.png`. Saved-design persistence, real catalogue authorization and external viewer remain unverified. No database, catalogue, production data, commit, push or deployment changed. See Master Plan §25.65; E04 remains PARTIAL.

### Master Goal continuation — Q01 backdrop and selection-cue source audit

Read-only inventory found that ordinary Editor appearance/bulk/finish sheets suppress the shared modal overlay, and custom colour is inline. Create/Edit Paint Group remains the confirmed Editor black/80 backdrop; its measured dimming is in Master Plan §25.56. Other shared site dialogs default to black/80; Product image zoom uses black/90 plus blur; Production OBJ/print galleries use white/80 plus blur. Local blurred badges/sticky headers are not full-page overlays. The 3D part contour remains subtle neutral white, while separate blue UI tokens remain for hover, Paint Group selection/drop targets, zone creation/drag feedback and range controls. Full source findings and owner gates: Master Plan §25.66. This was a source audit, not a runtime qualification of every modal. No code changed. Continue routine Editor use without dimming; get owner direction before redesigning Paint Group or changing the site-wide modal policy.

### Master Goal continuation — E02 multi-selection appearance copy reachability

Moved layer and zone appearance-copy review/apply controls into `BulkSelectionPanel` for multi-selection, using the focused item as the source and preserving the existing selected-target resolvers. Removed the duplicate floating layer-copy control and single-selection actions that had no destination. English, Traditional Chinese and Simplified Chinese hints now state which item is the source. Focused unit tests pass 17/17; TypeScript and production build pass. Anonymous Chromium with mocked REST/auth and a local OBJ verified zone copy to exactly one selected target while preserving its Z-axis plane, and layer copy of 40% opacity/Printed relief while retaining target text; both flows had zero console errors. Screenshots and full details are in Master Plan §25.67. No database was started or written; saved-design replay and hosted authorization remain open.

### Master Goal continuation — live scoped material-gradient browser qualification

Anonymous Chromium exercised the actual Editor route with a synthetic two-part OBJ and intercepted product, finish, auth and model requests. Two custom-colour zones were multi-selected; the panel preview listed exactly two eligible zones at 20% and 80% roughness, then applied successfully. The anonymous session draft read back overrides `0.2` and `0.8`, preserved both custom colours, and held no active official finish IDs. Browser errors: 0. Screenshots and limitations are in Master Plan §25.68. This is local interaction/session-draft evidence only; hosted authorization and durable signed-in persistence remain unverified. No database, catalogue or production data changed.

### Master Goal continuation — mobile gradient controls in the Editor bottom sheet

Repeated the anonymous mock Editor gradient flow at 390 × 844 with touch emulation. Two non-overlapping zones split at Y=0. Switching Layers/Properties tabs retained the two selected zones; review/apply completed at 20%/80% roughness. The viewport remained 339 px tall (200 px minimum), horizontal overflow was false, and the anonymous draft read back both custom colours and values. Cmd+Z removed only the gradient values; Cmd+Shift+Z restored them. Browser errors were 0. Viewport captures and limitations are listed in Master Plan §25.69. This does not qualify physical phones or signed-in hosted persistence.

### Master Goal continuation — mixed-target material-gradient exclusions

On the actual Editor with mocked data, selected two eligible custom-colour zones and one text artwork layer. Review showed eligible=2 and excluded=1 with the unsupported-target explanation; Cancel left recipe zones unchanged, while Apply updated only the two zones (20%/80%) and left artwork appearance untouched. Browser errors: 0. Captures and limitations: Master Plan §25.70. No database was started or reset; hosted persistence remains unverified.

### Master Goal continuation — unassigned material-zone gradient exclusion

In an anonymous mocked Editor with three disconnected OBJ parts, assigned custom material to two part zones and left the third unassigned. Review listed eligible=2, excluded=1, and the “assign a supported material first” reason. Cancel preserved all three recipes; Apply wrote roughness 0.2/0.8 only to the eligible zones and left the unassigned zone without appearance data. Browser errors: 0. Captures and limits are recorded in Master Plan §25.71. No database, catalogue or production data changed.

### Master Goal continuation — locked material-zone gradient exclusion

`scripts/e2e-local/calibrate/locked-gradient-exclusion.mjs` reproduces the anonymous Chromium flow on a synthetic four-part OBJ. Review of all four selected parts reports two eligible and skips the locked Part2 and hidden Part3; Cancel preserves the complete session draft, and Apply updates only Part0/Part1 roughness to 0.2/0.8 while leaving both excluded zone recipes unchanged. The lock and hidden index remain persisted; browser errors: 0. Captures: `/Users/a1234/.codex/visualizations/2026/12/06/wincyc-locked-gradient-target-repeat/review-1440x1000.png` and `applied-1440x1000.png`. Focused scoped-colour tests pass 22/22; `node --check` and `git diff --check` pass. This is anonymous session-draft evidence, not durable signed-in persistence or hosted authorization. See Master Plan §25.72. No schema, catalogue or production data changed; no commit, push or deployment occurred.

### Master Goal continuation — D18 loaded-format export contract

Extracted the Editor's existing loaded-model-to-export-format mapping into `exportFormatForSource` with no behavior change. Unit tests cover format selection and exporter behavior (23/23 total). Added independent Three.js r162 parser round-trips: OBJ+MTL preserves two named meshes, bounds and material assignments; STL preserves geometry bounds while exposing its geometry-only limitation; existing GLB tests verify standard PBR, node and physical-scale reload. The actual Editor browser fixture loads OBJ, STL and GLB and downloads matching `roundtrip.obj.zip`, `roundtrip.stl` and `roundtrip.glb`; browser errors: 0, database writes: 0. Captures: `/Users/a1234/.codex/visualizations/2026/12/06/wincyc-loaded-format-export/obj-export.png`, `stl-export.png` and `glb-export.png`. `npx tsc --noEmit`, production build and `git diff --check` pass. This is parser round-trip evidence, not third-party viewer qualification; durable artifact storage and role authorization remain open. See Master Plan §25.73.

### Master Goal continuation — E01 OBJ/GLB part detection regression

Added import-to-detector tests for OBJ+MTL material segments and reloaded GLB mesh nodes alongside existing disconnected-STL and material-group tests. The new OBJ test exposed duplicate display text (`Brass · Brass`); `modelParts.ts` now avoids repeating a material suffix while preserving meaningful mesh-plus-material labels. Focused importer/part/export tests pass 36/36 and the full local unit suite passes 336/336; TypeScript, targeted ESLint, production build and `git diff --check` pass. The build retains existing Browserslist, Tailwind utility and large-chunk warnings. Anonymous Chromium on the actual Editor showed independent `Brass`/`Enamel` OBJ+MTL rows and `Body · Alloy`/`Cap · Enamel` GLB rows; selecting one left the other unselected in each model. Browser errors and database writes: 0. Screenshots: `/Users/a1234/.codex/visualizations/2026/12/06/wincyc-model-part-detection/obj-mtl-regions-1440x900.png` and `glb-regions-1440x900.png`. No schema, catalogue, database, production data, commit, push or deployment changed. See Master Plan §25.74.

### Master Goal continuation — MO06/MO09 local GLB primitive coalescing

Real asset inspection found MO06 has 271 glTF meshes / 11,029 primitives and MO09 has 18 / 2,200. Added opt-in coalescing of sibling primitives into mesh-node geometry groups for ephemeral local GLB previews, preserving material-specific selectable regions. The default catalogue import keeps its old primitive topology to protect saved numeric part references pending revision-scoped IDs. In actual Editor browser runs, the local files rendered as 271 and 18 selectable regions; selection, single-region isolation and restore passed, MO09's embedded texture rendered, browser errors/API writes were 0. Focused GLB/import tests pass 24/24; the full unit suite passes 337/337, TypeScript and targeted ESLint pass, and `npm run build` exits successfully. Build emitted existing Browserslist data age, ambiguous Tailwind utility and large-chunk warnings. Screenshots: `/Users/a1234/.codex/visualizations/2026/12/06/wincyc-model-part-detection/mo06-regions-1440x900.png` and `mo09-regions-1440x900.png`. Limits and next gate: Master Plan §25.75.

Revision-aware identity follow-up: numeric recipe keys and importer `index/sourceIndex` are scoped to an exact traversal. `WIN-CYC-A02-A02B-CONTRACT.md` now specifies importer-typed locators bound to immutable asset revision and topology version, deterministic legacy index/face aliases, adapter-first replay, and explicit cross-format mapping. It requires old recipe/history/zone/export parity before persisted coalescing. Documentation-only update; `git diff --check` passes. See Master Plan §25.76. No database, schema, catalogue, production data, commit, push or deployment changed.

Stable identity prototype: `src/features/editor/lib/modelRegionIdentity.ts` now derives Web Crypto SHA-256 IDs from the asset revision, topology version, typed format locator and normalized discontiguous source-face runs. A pure legacy-index map accepts only valid revision-region IDs, preserves structurally identical many-to-one values, reports unmapped indices and rejects conflicts/malformed input. It is intentionally not connected to `DraftRecipe`, `ModelPart`, editor state or persistence. Focused unit suite passes 8/8; TypeScript, targeted ESLint and `git diff --check` pass. Full import alias generation, complete recipe/history/zone/paint-group/export adaptation, real asset repeat-load and persistent write integration remain next. See Master Plan §25.77.

At the §25.78 source-gate checkpoint, `product_model_formats` had mutable product/format paths and scale but no immutable revision ID/hash, and `VersionSnapshot.model.sha256` was written as `null`. Snapshot v2 subsequently added main-object and loose-OBJ dependency hashes plus verified historical replay (§§25.80–25.82). It still does not create an immutable asset revision ID, and `ModelFileLoader` does not pass a verified revision record into the Editor. Do not treat a URL/path or numeric importer index as stable identity. Establish dependency-complete revision IDs/retention through A02 before integrating region IDs or enabling persisted coalescing; details in Master Plan §25.78. This source finding is not authorization for hosted inspection or data changes.

D03 retention correction: CMS primary replacement and unlink no longer delete the previous model object, which a saved version may reference. Only new files from a failed, uncommitted upload/update are cleaned. The existing `cms-model-scale.mjs` scenario now verifies previous bytes after replacement and after unlink. Unit/type/lint/build checks and the E2E scenario syntax check pass; the DB-backed browser scenario was not run because its harness resets a disposable database. At this checkpoint, source trace showed version reload fetched only `recipe`; §§25.80–25.82 subsequently added snapshot-backed historical model/scale replay and OBJ sidecar fingerprints. Alternate-format retention, immutable revision records and reference-aware cleanup remain outstanding. See Master Plan §25.79.

Historical version integrity preflight: named saves now fingerprint the active stored model bytes and record the selected format path/scale; reload fetches recipe and snapshot, checks product/finish/size/model bindings and SHA-256, and leaves the Editor unchanged when exact bindings cannot be proven. The focused snapshot suite passes 11/11, TypeScript, targeted ESLint and diff checks pass. This does not yet load retained historical paths or frozen finish values into the renderer; snapshots with changed bindings are refused. Full model downloads during save/reload may be costly and require browser qualification. Next: implement pinned document context with Undo/Redo, then test against isolated local Storage. See Master Plan §25.80.

Historical version pinned render context now persists through the autosaved draft using its source version ID. On reopen, the route fetches the version scoped to the design, validates the frozen recipe/snapshot/product identity and model hash before initializing the historical renderer. Loose OBJ sidecar MTL/image dependencies are now included in version fingerprints; GLB, STL and `.obj.zip` use their self-contained archive/object hash. A missing or changed sidecar fails closed. A user can explicitly clear the pointer and open live product bindings. Recipe/history/snapshot/dependency tests pass 34/34; TypeScript, targeted ESLint, production build and diff check pass. Mocked-backend Chromium on the actual Editor confirms navigation away/back, reload, historical OBJ/MTL/texture load, fail-closed texture mismatch and explicit live-product fallback; 0 browser errors and 0 database/Storage writes. The database-resetting E2E harness was not run. Screenshots: `/Users/a1234/.codex/visualizations/2026/12/06/wincyc-version-reopen/`. See Master Plan §25.81.

### Master Goal continuation — strict saved-version snapshot validation

Strengthened `isVersionSnapshot` so version JSON from the database is checked before it enters the renderer: finish material values and ranges, saved product/size/colour identity fields, model scale and digests, sidecar paths, colours, gradients, brightness ramps and Paint Group structures now require valid shapes and finite domain values. This keeps existing snapshot v2 and serialization unchanged while refusing malformed renderer inputs. Regression coverage accepts a generated snapshot and rejects invalid metalness, non-finite gradient angle, malformed part colour and invalid dependency digest/path. Four focused suites pass 35/35; the full local unit suite passes 354/354. TypeScript, targeted ESLint, production build and `git diff --check` pass. The mocked-backend Editor browser flow passes on restored model, navigation/reload, sidecar mismatch fail-closed behavior and explicit live-product fallback, with 0 browser errors/writes. Hosted database read/write and the reset-based E2E harness were not used. See Master Plan §25.82.

### Master Goal continuation — MO06/MO09 Editor import timing sample

Extended the existing read-only MO06/MO09 Editor fixture to record time from Playwright file selection to the populated multi-region part list. On headless Chromium with SwiftShader, MO06 (15,880,676 bytes; 11,029 GLB primitives) reached 271 selectable mesh/material regions in 4,219 ms; MO09 (3,497,776 bytes; 2,200 primitives) reached 18 regions in 1,039 ms. Both retained independent selection/isolation/restore checks; the run had 0 browser errors and 0 database writes. Screenshots: `/Users/a1234/.codex/visualizations/2026/12/06/wincyc-model-part-performance/mo06-regions-1440x900.png` and `mo09-regions-1440x900.png`. This is one ordered software-rendered sample per model, not representative-device performance or an acceptance budget. `node --check` and `git diff --check` pass. Numeric D12 budgets remain deferred until bulk asset/device profiles are available; no threshold is inferred from this run. See Master Plan §25.83.

### Master Goal continuation — MO09 pink geometry vs. selection cue

The MO09 Editor capture showed pink/magenta segments despite no selected part and the Outline panel prompting the user to select an item. The source GLB itself declares three materials: metallic gold (447 primitives), pale pink `PBR 材质 (1)` (1,331 primitives), and saturated magenta `PBR 材质` (422 primitives). The unselected browser capture shows the same localized magenta segments. The actual selection contour remains the neutral-white `SelectionOutlinePass`; the user-visible pink is authored model material, not the selection indicator. No source model was modified. Evidence and limits: Master Plan §25.84.

### Master Goal continuation — conditional material-gradient review clarity


### Master Goal continuation — Editor PNG/JPEG viewport download

The Editor export panel now downloads a PNG or JPEG screen capture of the current WebGL viewport at its drawing-buffer resolution. The interface discloses that the image includes the current camera, lighting and editor overlays and is not a physical sample or manufacturing proof. Browser testing first caught blank image output; the Editor Canvas now creates its WebGL context with `preserveDrawingBuffer: true`. At the verified 1080 × 716 resolution this retains roughly 2.95 MiB of color-buffer data, before platform/GPU overhead; higher DPR increases memory. Keep this local to the Editor and review lower-memory devices.

The focused exporter suite passes 23/23. Actual mocked-backend Chromium downloads PNG (59,819 bytes) and JPEG (18,294 bytes), confirms both decode at 1080 × 716 and contain rendered detail; at 390 × 844 the in-viewport export panel also downloads a valid 390 × 339 JPEG. Local MO06.glb and MO09.glb each produce an inspected 1080 × 716 PNG containing their actual geometry and authored appearance. Loaded-format GLB, OBJ+MTL and STL downloads pass in the same run, with zero browser errors and API writes. TypeScript, targeted ESLint, production build and diff check pass. This remains viewport capture, not a clean reproducible artwork render, persistent artifact service or authorized download workflow. Evidence and full limits: Master Plan §25.87.

### Master Goal continuation — D08 autosave concurrency decision gate

Owner approved the conflict behavior recorded in A02 contract §7: compare-and-swap on `draft_updated_at`; preserve local edits and pause autosaving after a stale-write conflict; offer loading the latest version (which discards local edits) or explicitly confirming overwrite. The implementation is recorded in Master Plan §25.121. Local mocked-browser proof is client-path evidence only; hosted persistence, RLS and concurrent-session behavior remain to be qualified.

### 2026-12-07 — D08 conflict handling and M01 calibration recheck

Implemented the owner-approved stale-write policy in `useAutosaveDraft`, `EditorDesignPage`, and the workspace document bar. A focused mocked Chromium fixture verifies local draft retention, autosave pause, confirmed overwrite against the latest `draft_updated_at`, and explicit Load latest rehydration. It makes no external writes. Version snapshot/design compatibility tests pass 15/15; TypeScript, touched-file ESLint, script syntax and production build pass. Existing build warnings remain: outdated Browserslist data, ambiguous Tailwind utilities and large chunks.

The M01 browser calibration fixture now compares the legacy/shared renderer sequentially on one canvas: mean RGB delta 0 and zero changed pixels. The 23 exposed parameters visibly changed rendered pixels; fixed-light brushing angle changed 69,131 pixels. Projected groove pitch measured 0.8000 mm at 30 mm and 0.7980 mm at 60 mm. Fine subpixel grooves changed zero pixels at normal view and need macro inspection; this is digital-engine evidence, not factory-match approval. Browser evidence and limitations are documented in Master Plan §§25.121–25.122.

**Remaining:** hosted RLS/concurrent-session qualification; Material & Finish Lab remains PARTIAL pending general curved directional mapping and owner factory visual acceptance. Master Goal ACTIVE. No schema/catalogue/production data change, commit, push or deployment.


### Master Goal continuation — alternate-format region inspection

The actual Editor now allows selecting and temporarily isolating the named mesh/material regions in alternate OBJ+MTL and GLB views. Those alternate-format properties remain read-only so parser-specific indices cannot corrupt primary-format recipe assignments. A mock-backend Chromium run exercised the OBJ+MTL and GLB alternatives on a synthetic multi-region STL-primary product, verified isolation/restore and selection clearing on format changes, and reported zero browser errors or database writes. Focused part/bulk unit tests, TypeScript, targeted ESLint, build and diff check pass. This does not persist alternate-format appearance, outline or visibility edits; stable revision-scoped identities and cross-format replay remain behind A02/A02-B. See Master Plan §25.88.


### Master Goal continuation — E01 integration test sweep

The complete pure-unit suite `node --test scripts/e2e-local/unit/*.test.mjs` passes 357/357. TypeScript, the touched-file ESLint check, production build and `git diff --check` also pass. Repository-wide `npm run lint` remains red at 47 errors and 46 warnings across 17 files; the E01 files touched in the alternate-format correction pass targeted ESLint, and no unrelated lint cleanup was made in this checkpoint. The full browser scenario suite was not run because `suite.sh` creates and forcibly resets a local Supabase database, which is outside the current no-database-reset restriction. This is a local code-level integration checkpoint, not full programme acceptance.


### Master Goal continuation — part, layer and zone style-copy version replay

Expanded `scripts/e2e-local/calibrate/copy-style-version-replay.mjs` to exercise real Editor UI flows for layer, zone and OBJ part style copy, save all resulting changes through the named-version control, reset the mocked draft, then reload and verify each copied style. The test also verifies layer text/placement and zone plane geometry remain unchanged, the unselected text layer remains untouched, and historical OBJ/MTL/texture fingerprint validation still fails closed on mismatch with explicit fallback available. Latest Chromium run passed with zero browser errors. Auth, REST and Storage are intercepted and state is in memory; this verifies UI request/replay wiring, not real PostgREST, RLS, hosted Storage or server persistence. Full evidence and remaining gates: Master Plan §25.89. Real signed-in persistence qualification in an authorized isolated environment remains pending.


### Master Goal continuation — Paint Group custom-colour multi-selection

Paint Group tree rows now support modifier-based multi-selection, and bulk custom colour applies to selected groups through their existing `colour_hex` renderer binding. The preview explains that assigning a group fill removes member-level tint/gradient overrides. Official CYC finish assignments remain excluded at group level; groups containing hidden, locked or raster members, missing/empty groups and parent/child-overlap selections are rejected explicitly. The named-version browser flow selected two groups with Cmd, applied one custom colour, and reloaded both assignments with former member tints cleared. Focused E02 unit tests pass 18/18, TypeScript and touched-file ESLint pass, and the production build succeeds with the repository's existing Browserslist, Tailwind utility and large-chunk warnings. `git diff --check` passes. Auth/REST/Storage are mocked; no database or Storage writes. Evidence and limitations: Master Plan §25.90.


### Master Goal continuation — repeatable local MO06/MO09 import timing

Extended `scripts/e2e-local/calibrate/model-part-detection.mjs` with an opt-in 1–10 repeat count (default remains one). Three same-session Chromium/SwiftShader imports per sample produced identical selectable region counts. MO06 (15.88 MB, 11,029 primitives, 271 regions) measured 4,270/4,057/5,056 ms (median 4,270; range 999). MO09 (3.50 MB, 2,200 primitives, 18 regions) measured 2,863/2,658/3,754 ms (median 2,863; range 1,096). Browser errors and database writes: zero. These warm-session headless timings are diagnostic only; physical devices, cold starts, network/storage, memory and numeric D12 budgets remain unqualified until bulk-upload assets and the approved device matrix are available. Screenshots and full method: Master Plan §25.91.


### Master Goal continuation — Paint Group style copy

Added Shift range selection for Paint Groups and a reviewed group-to-group appearance copy for the active group's existing fill or gradient. Destination names and members remain unchanged; the existing group-fill behavior clears child colour/gradient overrides and preserves member material assignments. Targets containing hidden, locked, raster or individually selected members are excluded in preview. Focused bulk appearance tests pass 20/20, the full local unit suite passes 360/360, TypeScript and targeted ESLint pass, and the actual Editor mocked-backend Chromium flow exercises Shift selection, group fill copy, Undo/Redo, custom group colour and named-version save/reload with zero browser errors. Production build and `git diff --check` pass. The mock does not verify hosted persistence, RLS or Storage. See Master Plan §25.92.


### Master Goal continuation — official finishes on Paint Group members

Official finish selection on a Paint Group now applies the existing per-member finish identity to compatible part/layer members through the shared renderer path. The resolver checks visibility, locks, supported paint targets, non-empty groups, zone capacity and parent/child overlap; applying clears conflicting group fills/gradients and member tint/gradient overrides. The focused batch-appearance suite passes 21/21 and the full local unit suite passes 361/361. TypeScript, targeted ESLint, syntax checks and `git diff --check` pass; the production build succeeds with existing Browserslist, Tailwind utility and bundle-size warnings. Chromium on the actual Editor fixture verifies mixed member application, Undo/Redo, style copy, modifier/range selection and named-version replay with zero browser errors. Auth/REST/Storage are mocked; hosted persistence and RLS remain unverified. See Master Plan §25.93.


### Master Goal continuation — multi-parameter gradients on Paint Group members

The existing discrete material-gradient workflow now expands selected Paint Groups to their compatible part and layer members and assigns each member renderer-bound appearance values in stored group order. It preserves source finish provenance and remains one undoable recipe edit. Group resolution is atomic across hidden, locked, unavailable, raster, unassigned and parent/child-overlap cases. Focused material/bulk tests pass 46/46, including all current scalar material bindings on grouped artwork layers; the full local suite passes 364/364. TypeScript, targeted ESLint, script syntax, production build and diff checks pass; the build retains existing Browserslist, Tailwind utility and large-chunk warnings. The actual Editor Chromium fixture verifies a four-member part/layer gradient, Undo/Redo and named-version save/reload with zero browser errors. Auth/REST/Storage are mocked; hosted persistence/RLS remain unverified. Screenshot and limitations: Master Plan §25.94.

### Master Goal continuation — neutral selection and drop cues

Changed Editor part-row hover, Paint Group selection/drop/member states, layer drag destinations, and the zone-creation panel from saturated blue to neutral foreground/secondary styling. The 3D part contour remains the existing subtle white overlay; generic gradient sliders retain their current accent. The focused unit suite passes 21/21, TypeScript, touched-file ESLint, browser-script syntax, production build and `git diff --check` pass. An actual Editor Chromium fixture with mocked Auth/REST/Storage confirms two selected Paint Groups have neutral computed border/background RGB values and displays the four-member material-gradient review with zero browser errors. Screenshot and details: Master Plan §25.95. Hosted authorization and persistence remain unverified; the Paint Group edit card still occludes part of the viewport and requires its recorded UX review.

### Master Goal continuation — historical sidecar mismatch replay

Traced the saved-version mismatch browser timeout to Chromium reusing cached Storage bytes: clearing the browser cache alone did not force the historical sidecar to be downloaded again. The focused version-reopen and full Editor fixtures now disable the network cache before corrupting the mock sidecar and assert that a fresh texture request occurs. Both browser flows pass. The full flow also rechecks style copy, Paint Group official finish/material gradient, Undo/Redo, named-version save/reload, fail-closed sidecar mismatch and explicit live-model fallback, with zero browser errors and no database/Storage writes. Evidence and limitations: Master Plan §25.96. This is mocked client-flow evidence; hosted persistence/RLS/Storage remain unqualified.

### Master Goal continuation — reconcile model retention and snapshot status

At this documentation checkpoint, current-status sections had been reconciled for primary retention and snapshot-v2 replay, but alternate replacement/removal still deleted old objects. §25.97 supersedes that lifecycle statement: both primary and alternate old bytes are now retained, without a reference ledger or safe garbage collection. This earlier checkpoint also corrected “model hash null”, “version snapshot v1”, and “no snapshot replay” in current-status sections. `git diff --check` passed at the time. Documentation-only; see §25.97 for latest implementation and verification.

### Master Goal continuation — retain replaced and unlinked alternate model files

Updated `src/components/admin/product-editor/ProductModelFormats.tsx` to retain old alternate-format Storage objects on row replacement and removal. Exact path retention is necessary for saved design snapshots that fingerprint historical model bytes. `scripts/e2e-local/calibrate/alternate-model-retention.mjs` now exercises a compare-and-set failure, successful replacement, unlink and historical reopen through the CMS and Editor with mocked Auth/REST/Storage. On the failed write, the mock confirms exactly one deletion of the new product-scoped candidate while preserving the prior object/row. After successful replacement and unlink, the named version pinned to the old path passes snapshot hash validation and renders one mesh. Browser errors: 0; no external database or Storage writes occurred. Current status and limitations: Master Plan §§11, 25.49, 25.97. Node syntax, TypeScript, targeted ESLint, production build and `git diff --check` pass. Safe garbage collection remains gated on a revision/reference ledger and its approved A02/A02-B architecture/security contract.

### Master Goal continuation — pinned model identity in combined version replay

The combined Editor fixture now waits for the named version's `source_version_id` autosave and asserts that it survives navigation and page reload before testing a corrupted historical sidecar. This removes a test race where recipe assertions completed before the model-revision pointer had persisted, causing the final mismatch check to load an ordinary draft. The full mocked Chromium flow now passes version replay, group/layer/part/zone appearance operations, fail-closed sidecar verification, and explicit live-product fallback with zero browser errors. It remains client-side fixture evidence, not hosted persistence/RLS/Storage acceptance. See Master Plan §25.98.

### Master Goal continuation — local integration regression checkpoint

The current local unit suite passes 364/364 after the historical version replay fixture correction; `npx tsc --noEmit` and `git diff --check` pass. No production build was rerun because this checkpoint changes only a browser fixture and documentation; the latest application-source build remains the result recorded at Master Plan §25.97. Independent viewer validation remains open: Blender, Assimp, MeshLab and another model-reader package are not available locally, so Three.js r162 round-trips remain parser interoperability checks rather than third-party fidelity evidence. Master Plan §25.99 records scope and limitations.

### Master Goal continuation — shared product 3D readiness regression

Added `scripts/e2e-local/unit/model3d-readiness.test.mjs` for the existing shared catalogue/detail rule: only a stored model with confirmed scale is 3D-ready; a legacy URL alone does not make the Editor available. The test also protects product-slug URL encoding. Focused tests pass 2/2, targeted ESLint and TypeScript pass, and `git diff --check` passes. No runtime behavior changed. The canonical product/revision resolver and hosted brand-access proof remain open under A02/A02-B; see Master Plan §25.100.

### Master Goal continuation — D11 local image authorization check

Reverified the focused Deno authorization/request/image suite: 9/9 pass. The image-generation Edge Function passes `deno check`, and `git diff --check` passes. Hosted function deployment/configuration, hosted role predicate, Storage authorization and image writes are not verified; image generation stays deferred until bulk upload and product analysis. Master Plan §25.101 records the boundary.

### Master Goal continuation — neutral selection palette-icon regression

Extended the existing actual-Editor mocked Chromium replay to assert that the selected-object palette icon resolves to neutral RGB channels, protecting the owner's white/no-blue selection direction. The complete version-replay and batch-appearance scenario passes with zero browser errors and no database/Storage writes. Screenshot and scope: Master Plan §25.102. The UI already used a neutral token, so no production component changed. Paint Group's dimming modal remains pending its UX decision.

### Master Goal continuation — M02 shared material compiler boundary

Source review confirms G1 `compileMaterial()` is currently used only in `CalibrationViewport.tsx`; production `EditorModel`/`useLayerMaterials` and Product Detail/Trim Library `ProductModelStage` still use the legacy `finishMaterial` family. R5B explicitly limited its surface-mapping work to fixtures, so production integration requires the owner's decision to lift that boundary and a capability-gated plan with legacy fallback. No application or material behavior changed. Details and exact paths: Master Plan §25.103.

### Master Goal continuation — selected Paint Group export

Selected Editor export now expands valid Paint Groups to their current part and artwork-layer members, deduplicates overlaps with direct selections, and rejects stale/empty groups or zone selections. The resolved group scope is exercised through GLB, OBJ+MTL and STL serializers, including exact STL triangle count. Zone geometry remains unsupported because there is no zone-face clipping export path. Focused exporter tests pass 26/26; TypeScript, targeted ESLint, production build and diff check pass. Actual mocked Chromium downloads a selected Paint Group with each format as the fixture product's primary model: OBJ+MTL includes two member meshes and an MTL sidecar, GLB includes PartTarget and excludes PartSource, and STL has 1,056 selected triangles versus 1,068 for the full design. The full existing version-replay/Undo/Redo browser fixture also passes; browser errors and DB/Storage writes are zero. Appearance loss warnings remain. Alternate-format surfaces still do not expose primary Paint Group editing. See Master Plan §25.104.

### Master Goal continuation — locked and hidden mixed gradient targets

Reran the actual Editor Chromium fixture with four synthetic parts. Its review showed two eligible parts and explicitly excluded one locked part and one hidden part. Cancel preserved the entire anonymous session recipe; apply assigned 20%/80% roughness only to eligible members and left the excluded zone appearances and lock/visibility state unchanged. Browser errors and backend data writes were zero. See Master Plan §25.105; screenshot: `/Users/a1234/.codex/visualizations/2026/12/06/wincyc-locked-gradient-target-repeat/review-1440x1000.png`.

### Master Goal continuation — selected face-zone geometry export

Selected export now clips supported face-based zones to their current geometry mask. Availability is gated on having no plane zones and every current mesh having a complete, triangle-uniform `zoneIndex` map; unsupported indexed shared-vertex masks, morph geometry and mixed selections fail closed. Zone shader appearance is explicitly disclosed as not baked. Focused exporter tests pass 30/30; TypeScript, targeted ESLint, production build and diff checks pass. Mocked Chromium Editor downloads verify selected-versus-full geometry counts for OBJ+MTL (1/1,046 faces), GLB (36/3,204 position vertices) and STL (12/1,068 triangles), with zero browser errors and no external backend writes. See Master Plan §25.106 and screenshots under `/Users/a1234/.codex/visualizations/2026/12/06/wincyc-zone-export/`. This is not material-appearance baking, hosted authorization or third-party viewer acceptance.

### Master Goal continuation — full local unit suite — 2026-12-07

Ran `node --experimental-strip-types --test scripts/e2e-local/unit/*.test.mjs`: **373/373 passed**. This broad local unit run supplements, but does not replace, the scoped browser/export evidence in Master Plan §25.106 or hosted authorization, build, visual, device and integrated workflow acceptance. No application source changed during this run. The next eligible E04/Q01 viewport verification is recorded in §25.108; retain the dirty worktree and do not commit, push or deploy without separate authorization.

### Master Goal continuation — mobile selected geometry export

Extended `scripts/e2e-local/calibrate/paint-group-export-formats.mjs` with configurable viewport/touch emulation and mobile workspace-tab handling. At 390 × 844, mocked Chromium downloaded selected Paint Group and selected face-zone geometry in OBJ+MTL, GLB and STL. Object/triangle/vertex counts matched the desktop fixture; browser errors and external backend writes were zero. Repeated the 1440 × 900 run successfully, including the plane-zone export disable gate. `node --check` passed. Evidence: `/Users/a1234/.codex/visualizations/2026/12/07/wincyc-zone-export-mobile/` and `/Users/a1234/.codex/visualizations/2026/12/07/wincyc-zone-export-desktop-repeat/`. The mobile export panel visually overlaps part of the viewport without dimming; record for Q01 review. Synthetic geometry and mocked requests do not establish physical-device or hosted acceptance. Zone finish/shader appearance remains unbaked.

### Master Goal continuation — unobscured mobile export sheet

The Editor's mobile export details now use the existing non-modal Sheet with its dimming overlay disabled; desktop keeps the existing floating panel. The mobile sheet reserves its own scrollable detail area and pins Cancel/Download actions, preserving the upper Editor viewport. The mocked Chromium fixture asserts no Radix overlay, verifies that the sheet starts below 55% of viewport height, and confirms Escape closes/reopens the sheet. At 390 × 844, selected Paint Group and face-zone export passed for OBJ+MTL, GLB and STL with zero browser errors and zero external writes. Desktop 1440 × 900 export and plane-zone disable regression also passed. TypeScript, touched-file ESLint, script syntax, production build and diff check pass. Screenshots: `/Users/a1234/.codex/visualizations/2026/12/07/wincyc-export-sheet-mobile/` and `/Users/a1234/.codex/visualizations/2026/12/07/wincyc-export-sheet-desktop/`. The remaining overlap is limited to the lower canvas below the sheet. Physical-device/hosted testing and zone appearance baking remain open. Master Plan §25.109 records measurements and constraints.

### Master Goal continuation — Saved Designs library search and reopen flow

Added `scripts/e2e-local/calibrate/saved-designs-library-mocked.mjs` and verified the actual Editor Saved Designs panel at 1440 × 900 and 390 × 844. Product-SKU search returns both mock designs; name search filters to the MO09 fixture; opening it loads its OBJ in a new tab and leaves the original Editor unchanged. Browser errors and mocked backend writes were zero. The Vite frontend was stopped after the run. Evidence and limitations: Master Plan §25.110; screenshots under `/Users/a1234/.codex/visualizations/2026/12/07/wincyc-saved-designs-mocked/`. This is client UI evidence, not hosted persistence/RLS/Storage acceptance.

### Master Goal continuation — read-only connected cloud schema/security refresh — 2026-12-07

The Lovable project search found the published WinCYC project and confirmed its Supabase database is enabled. SELECT-only inspection found 14 hosted migration-ledger rows (latest `20260615193612`), whose stored statement hashes match 14 local migration bodies; 21 of 35 local migration files do not appear in that ledger. The hosted schema contains later-design tables despite the ledger, while `product_model_formats` is absent remotely. Authenticated RLS policies on legacy `design_sessions`, `design_layers` and `design_exports` permit all rows, and the role holds `TRUNCATE` grants on those relations. PostgreSQL row security does not apply to `TRUNCATE` ([official docs](https://www.postgresql.org/docs/current/ddl-rowsecurity.html)), though the authenticated app client's ability to reach SQL execution was not tested. Legacy Composer uses public `design-assets` for backgrounds and exports; its bucket and `flipbook-assets` allow any authenticated user to write/update/delete. `design_quotes` lacks a same-design/version invariant and the approved product-first RFQ fields. This is schema/policy metadata evidence, not runtime role testing. No business rows, Storage object names/content, DDL, writes, migration application or publish were performed. Details and exact policy/constraint evidence: Master Plan §25.111. A02/A02-B remain incomplete; reconcile before migration or hosted feature qualification.

### Master Goal continuation — local regression suite repeat — 2026-12-07

After the Saved Designs and mobile export checkpoints, reran `node --experimental-strip-types --test scripts/e2e-local/unit/*.test.mjs`: **373/373 passed**. The Vite preview used for browser checks was stopped. This does not establish hosted auth/RLS, physical-device acceptance or integrated customer-to-Sales behavior.

### 2026-12-07 — Q01 mobile Product / Trim Library 3D preview recheck

Added `scripts/e2e-local/calibrate/product-preview-colour-mocked.mjs`. Actual Product Detail and Trim Library detail routes passed mocked Chromium at 320×740, 390×844 and 1440×900: live swatch, custom HEX preview before Apply, attached-finish selection and alternate STL→OBJ model swap. Mobile stage remains visible during control interaction; the inline picker adds no dimming overlay. Browser errors/backend writes: 0. Screenshots: `/Users/a1234/.codex/visualizations/2026/12/07/wincyc-product-preview-mocked/`. This does not cover physical devices, hosted persistence/authorization or factory visual match. Mutation-based scenario `mobile-product-3d-preview.mjs` was intentionally not run. See Master Plan §25.112.

### 2026-12-07 — Q01 Editor overlay/selection source reconciliation

Rechecked current Editor panel consumers after appearance/bulk/export edits. Paint Group create/edit remains the only active Editor modal using the shared black/80 dialog overlay; appearance and finish pickers plus mobile export Sheets suppress their overlays, and Product/Trim custom HEX is inline (§25.112). Existing runtime evidence remains applicable: Paint Group outside-dialog luminance ratio 0.202 with no blur (§25.56); selection contour remains white, 1 px, strength 0.25, no glow, with controlled evidence in §§25.34/25.38. Paint Group dialog-to-inspector change remains owner-gated. No source changes in this audit.

### 2026-12-07 — actual Editor finish-picker backdrop runtime check

Added `scripts/e2e-local/calibrate/appearance-picker-overlay-mocked.mjs` and exercised the actual part AppearanceControl finish picker at 390×844 and 1440×900 with a synthetic OBJ+MTL Editor design. Both views mounted a modeless semantic Sheet with no Radix overlay/filter; canvas remained in layout and the mobile upper model stayed visible. Browser errors: 0. Auth/REST/Storage were mocked; any recipe autosave PATCHes were held in memory, with no external writes. Desktop Sheet covers a narrow strip at the canvas's right edge but does not dim/blur the rest. Screenshots: `/Users/a1234/.codex/visualizations/2026/12/07/wincyc-editor-appearance-picker-mocked/`. Paint Group modal remains separately owner-gated; details in Master Plan §25.114.

### 2026-12-07 — A05 shared view-only 3D preview eligibility

`pickFamilyFeatured()` previously preferred a product only when legacy `model_url` was present, unlike Product Detail which also previews `model_storage_path`. Added `canPreview3D()` and shared it between the featured family picker and Product Detail. Kept editor readiness (`model_storage_path` + confirmed scale) separate from view-only preview eligibility. Focused readiness tests: 3/3; TypeScript and touched-file ESLint passed; production build passed with existing Browserslist/Tailwind/chunk-size warnings. See Master Plan §25.115. Canonical immutable asset/revision parity, hosted authorization and catalogue-to-Editor role testing remain open; no catalogue/data/schema changes.

### 2026-12-07 — approved Paint Group non-dimming panel

Owner approved replacing the dimming Paint Group create/edit dialog with an in-Editor non-modal panel. `PaintGroupsSection.tsx` now uses the existing overlay-free Sheet style, with a 58dvh phone sheet and a right panel capped at 448 px on wide screens. Escape, Cmd/Ctrl+Z isolation, create/edit state, Save and Cancel are retained. Mocked Chromium at 390×844 and 1440×900 verified no overlay or blur, canvas pointer events remain enabled, Save creates a group, Cancel discards a new draft, and Escape discards unsaved edits. Browser errors and external backend writes: 0; attempted autosave PATCHes were intercepted in memory. Evidence: `/Users/a1234/.codex/visualizations/2026/12/07/wincyc-paint-group-panel-mocked/`. Full measurements and limits in Master Plan §25.116. Re-run build and focused checks after the final UI edit before closing this checkpoint.

**Final verification:** the focused readiness tests pass 3/3; `npx tsc --noEmit`, targeted ESLint, both browser-fixture `node --check` commands, and `npm run build` pass. Build warnings are the existing stale Browserslist data, ambiguous Tailwind arbitrary utilities and large chunks. The local Vite server was stopped after the mocked browser capture.

### 2026-12-07 — E04 current-status reconciliation

Corrected the Master Plan's current E04 status: selected Paint Groups and supported face-based zones already export geometry in GLB, OBJ+MTL and STL (§§25.104, 25.106). Plane zones and unsupported topology remain gated; appearance is not baked. Focused exporter suite passes 30/30. Durable pinned artifacts, all-role authorization/retention, independent viewer fidelity and fixed-scene/PDF/editable-design outputs remain open. No application or data changes.

### 2026-12-07 — E04 fixed-scene studio image export

Added an optional fixed-camera Studio render beside the existing Current view capture in the Editor export panel. It produces PNG/JPEG at 1200 × 1200 using the existing procedural studio PMREM and production tone mapping, preserves current design materials, excludes hidden/editor-only objects and does not alter the live camera or recipe. Actual Chromium verification with GET-only mocks exported a synthetic OBJ, owner-provided MO06.glb and MO09.glb at desktop; MO09 also rendered through the fixed-scene path at 390 × 844. All fixed outputs decode at 1200 × 1200; prior Current view capture still works at desktop and mobile resolutions. Browser errors and external writes: 0. The focused exporter suite is 30/30; TypeScript, touched-file ESLint, browser script syntax, production build and diff check pass. Evidence: `/Users/a1234/.codex/visualizations/2026/12/07/wincyc-fixed-studio-preview/`; full scope and limitations in Master Plan §25.118. Durable/revision-pinned storage, role authorization, PDF and consumer-viewer fidelity remain open. Build warnings are unchanged.

### 2026-12-07 — accumulated Master Goal unit regression

Ran `node --experimental-strip-types --test scripts/e2e-local/unit/*.test.mjs`: **374/374 passed**. This is local unit evidence only; hosted policy/storage access, physical devices and the complete customer-to-Sales workflow remain untested. Reconciled the current Master Plan E01–E04 matrix and §20 to describe the fixed-scene Studio output from §25.118. PDF layout/content still requires an approved page/document purpose and immutable data contract; no PDF implementation or product data change was made.

### 2026-12-07 — M01 Material & Finish Lab coverage continuation

Enabled all 135 source-controlled factory chart identities in the development-only Material & Finish Lab. The eight representative G1 finishes retain their experimental recipes; the other 127 now generate schema-validated custom digital starts from the existing taxonomy, F0 and coating mappings. The approximate chart sRGB reference remains distinct from conductor F0, and custom starts preserve source CYC provenance without an active official identity. Unsupported patterns, fluorescence, incomplete coating data and combined plating/coating optics are disclosed. No official catalogue record, schema, published preset or product material changed.

Evidence: taxonomy generator check covers all 135 codes; focused recipe tests 4/4; full unit suite 378/378; actual Chromium confirms 135 enabled entries, CYC-0031 baseline restore, custom CYC-0124 provenance, combined coating/fluorescence notices and editable colour. At 390×844 there is no horizontal overflow; browser errors 0. Existing G1 coupon harness passes same-canvas Legacy/shared pixel parity (0 differing pixels), all 23 recipe controls visibly affect the render, subpixel grooves match flat (0 changed pixels), and 30/60 mm pitch reads 0.800/0.798 mm. TypeScript, touched-file ESLint and production build pass with existing Browserslist/Tailwind/chunk warnings. Evidence: `/Users/a1234/.codex/visualizations/2026/12/07/wincyc-calibration-library/` and `/Users/a1234/.codex/visualizations/2026/12/07/wincyc-g1-current-recheck/`.

M01 remains partial: 127 starts are uncalibrated; unsupported patterns, fluorescence, multilayer coating and general curved directional mapping remain; Lab-to-customer Editor integration and factory visual review are pending. See Master Plan §25.123. No commit, push, deployment, database or catalogue write.

### 2026-12-07 — M01 nickel brush diagnosis

Controlled local Lab sweep confirmed the experimental HP BRUSHED NICKEL preset's anisotropy 0.8 creates a washed-out broad reflection (mean luminance 245.80 versus 130.81 at 0.2 and 95.31 at 0); linear grooves are visible in the 8× macro view at 0.2. Physical 0.002 mm grooves are subpixel in this setup. Exploratory 0.01 mm grooves read more clearly in macro but not at normal distance, so no recipe was changed. Directional light is bound; intensity 80→1000 changes 47,548/371,280 canvas pixels, mean RGB delta 0.634 with the studio PMREM unchanged. Evaluate a separated inspection environment before changing it. Evidence: Master Plan §25.125 and `/Users/a1234/.codex/visualizations/2026/12/07/wincyc-nickel-brush-diagnostics/`. No application or data changes.

### 2026-12-07 — M01 separate directional inspection mode

Added a Lab-only “Directional inspection (reduced studio)” lighting option. It uses a separate subdued neutral PMREM plus the existing adjustable directional light; prior Editor-studio and studio-plus-direction modes are unchanged. Fixed Chromium comparisons at 1440×900 across eight light azimuths on the nickel disc and sphere: disc luma 197.88–219.72, sphere 106.73–115.26, with no near-black nickel pixels under threshold and no browser errors. The prior mode washed out 45.8–62.1% of disc material pixels above luma 245; the reduced mode had none above 245. All eight experimental representatives rendered on both shapes in both modes at one fixed direction; gun metal needs its own full-angle review. Mobile 390 px has no horizontal overflow. Focused lighting tests 3/3, TypeScript and build pass; ESLint 0 errors with the known Fast Refresh warning. Measurements/screenshots: Master Plan §25.126 and `/Users/a1234/.codex/visualizations/2026/12/07/wincyc-directional-inspection-final/`. This improves inspection only; M01 remains partial and factory calibration is pending.

### 2026-12-07 — M01 Gun Metal directional sweep

Completed CYC-0004 HP GUN METAL's 8-direction disc/sphere sweep in both directional modes, plus the reduced-studio mode at light intensity 1000. The sphere remains dark in both: 65.5% near-black pixels in the original mode, 75.2–76.7% in reduced studio at 350, and 74.1–76.5% at 1000. A narrow disc reflection appears near 225°; greater light intensity does not make the sphere broadly readable. No F0, recipe or light compensation was made. This is a documented finish-specific limit, not a passed universal lighting result. Screenshots: `/Users/a1234/.codex/visualizations/2026/12/07/wincyc-gunmetal-directional-sweep/` and `/Users/a1234/.codex/visualizations/2026/12/07/wincyc-gunmetal-inspection-1000/`; details in Master Plan §25.127. No browser errors; no data or production changes.

### 2026-12-07 — M01 Pearl White experimental refinement

Updated only the development Lab's CYC-0109 experimental starting recipe: pearl response 0.15→0.8, fixed film thickness 250→500 nm, film IOR remains 1.3. Same-canvas Pearl sphere tests show view-dependent cyan/pink thin-film colour more clearly at yaw 0°, 120° and 240°. A six-angle/amount, thickness, IOR and roughness sweep confirms these controls affect the renderer; response remains a simplified single-layer effect, with no flakes or multilayer scattering. Focused chart/recipe identity tests pass 5/5, including unchanged CYC-0031 identity and CYC-0109 code/parameters; TypeScript and build pass; browser errors 0. Screenshots: `/Users/a1234/.codex/visualizations/2026/12/07/wincyc-pearl-angle-diagnostics/`; details in Master Plan §25.128. This is experimental digital appearance, not factory approval.

### 2026-12-07 — M01 gold/brass/enamel/rubber controlled light sweep

Ran the actual Lab's original and reduced-studio directional modes across eight azimuths on discs and spheres for CYC-0013 Bright Gold, CYC-0012 Matt Brass, CYC-0106 Gloss Enamel and CYC-0108 Rubber White. All four rendered without shader/runtime errors. None reached near-black under the <25 luma threshold except a maximum 0.066% edge pixels on enamel discs. Gold is convincing on the sphere but its flat disc appears comparatively uniform except under a moving highlight; matt brass remains diffuse and stable; gloss enamel has clear coat reflections; rubber stays matte with subtle normal-view grain, visible more clearly under existing 8× macro evidence. No recipe/F0/light changes. Full table and limitations: Master Plan §25.129; captures `/Users/a1234/.codex/visualizations/2026/12/07/wincyc-finish-quality-review/`. M01 remains partial.

### 2026-12-07 — M01 135-finish taxonomy capability inventory

Read-only classification of all 135 `CALIBRATION_AXES` identities and current limitation disclosures. Process counts: ROLL 70, HP 35, PAINT 27, ECO 3. 27 lack a base family, 95 lack a surface classification, 108 lack coating, 121 lack effect, and 128 lack a pattern classification; these counts overlap. `calibrationLimitations()` reports 22 specific known gaps across combined plating/coating, oxide/black-cover/contrast/stone-wash effects, unsimulated chart patterns, metallic/velvet/glitter microstructure and fluorescence. All 135 remain editable custom digital starts; only eight have designated experimental representative recipes. Exact identifiers and implementation implications: Master Plan §25.130. This inventory does not mark the other starts qualified. No source/data changes.

### 2026-12-07 — M01 oxide-family procedural preview binding

Connected the three explicit OXIDE taxonomy rows (CYC-0054, CYC-0073, CYC-0133) to the existing shared patina shader via custom classification-based starting recipes. Each remains custom, with source CYC provenance only; no active official code or catalogue record. Preview coverage 0.8 is chosen for visible screen response and is explicitly unqualified against physical samples. Focused recipe/lighting tests 9/9, TypeScript and production build pass (existing Browserslist/Tailwind/chunk warnings). Chromium/SwiftShader disc A/B coverage 0.8 vs 0 changed 42,697 / 42,699 / 42,697 pixels respectively; maximum channel delta 9 / 10 / 10; browser errors 0. Actual captures and limitations: Master Plan §25.131 and `/Users/a1234/.codex/visualizations/2026/12/07/wincyc-oxide-recipe-qualification/`. M01 remains partial.

### 2026-12-07 — M01 calibration inspection controls and representative review

Added directional light elevation and renderer-bound exposure controls to the development Lab. Default light direction and exposure exactly preserve the previous renderer settings; these remain separate preview state, not recipe history. A/B viewports share settings. Focused lighting tests 2/2. Same-frame 884×420 pixel checks: azimuth changed 1,917 pixels, elevation 2,538, exposure 60,835. Refreshed actual Lab renders for eight experimental finishes across discs/spheres, eight nickel light azimuths, three pearl camera azimuths and macro inspection. The new fixed-buffer harness keeps G1 renderer parity tests apples-to-apples. Full unit suite 380/380; G1 browser checks pass; TypeScript, targeted lint and build pass with existing warnings plus one Fast Refresh lint warning in CalibrationViewport.

Visual review has not closed M01: nickel brushing remains hard to read at normal scale; off/on macro changed 296,140 pixels but the on image was dominated by a broad saturated highlight instead of a readable groove close-up. Flat gold/gun-metal discs still read less convincingly than spheres; pearl lacks enough angle-dependent character; rubber/matt microtexture is subtle. These remain explicit material-quality issues; no F0, recipe, shader or factory-lighting compensation was applied. Evidence and exact limitations: Master Plan §25.124. No database/schema/catalogue/product data changes, commit, push or deployment.

### 2026-12-08 — M01 WINC ten-recipe Lab set and conductor F0 correction

Implemented the owner's exact ten supplied WINC recipes as custom Material & Finish Lab starts. The Lab shows these ten only; all 135 official CYC identities and other catalogue surfaces remain intact. Ring is interpreted as linear-brush direction in degrees, Grv as normalized 0–1 strength mapped to 0–0.1 mm peak-to-valley depth, Age as procedural oxide coverage, and pitch is held at the existing 0.08 mm because no pitch was supplied. These are preview conventions, not extra WINC measurements. A compiler audit found HEX-derived tint could alter effective metal F0. Metal recipes now use neutral white tint to retain family F0; HEX is only the displayed sRGB reference. Matt Black remains dielectric and uses its HEX as base colour. Pearl Nickel uses the shared Three.js r162 iridescence input with explicitly experimental inherited defaults.

Focused tests pass 19/19, including exact compiled F0 preservation; TypeScript, production build and Chromium/SwiftShader disc/sphere checks pass. All ten render without browser/shader errors and retain custom identity without an active CYC code. Under one identical high-angle inspection setup, Gunmetal remains near-black on the disc; Bright Nickel has a warm cast; Pearl Nickel shows strong angle-dependent colour from non-WINC film values. No per-finish lighting/F0 compensation or production data change was made. Corrected evidence: Master Plan §25.133 and `/Users/a1234/.codex/visualizations/2026/12/08/winc-10-recipe-review-f0-separated/`. M01 remains partial pending owner visual acceptance and wider surface qualification.

### 2026-12-08 — M01 curved-surface oxidation and microtexture

Extended the shared G1 compiler with product-local triplanar grain and oxide for volume previews (sphere, bevel/sides/rear, axial cylinder, and scale-confirmed product meshes). Planar faces retain mapped brushing/grain/oxide; the cylinder retains axial linear brushing and receives volume effects. The UI now states curved mapping limits, including unsupported sphere/product directional brushing and anisotropy, and unavailable edge-only masks on closed volumes. Focused material tests 25/25, TypeScript and production build pass. Chromium/SwiftShader pixel A/B checks: sphere oxide 60,844 changed pixels (max delta 60), disc plus bevel oxide 48,664 (65), cylinder grain 342,762 (60), cylinder oxide 364,990 (47); browser/shader errors 0. Ten recipes were recaptured on discs and spheres; Pearl Nickel was checked at three angles. Evidence: `/Users/a1234/.codex/visualizations/2026/12/08/winc-curved-material-effects/` and `/Users/a1234/.codex/visualizations/2026/12/08/winc-10-recipes-curved-effects/`. Actual product branch still relies on confirmed physical scale and was not browser-tested; no rescaling or catalogue/schema change. Directional curved brushing, volume anisotropy, volume edge masks and physical/factory matching remain open. Details in Master Plan §25.134. M01 remains PARTIAL.

### 2026-12-08 — M01 reference-driven Lab controls

Added attributed public visual-source links for all ten WINC recipes, HTTPS direct-image comparison with source attribution, local PNG/JPEG/WebP upload, and an explicit non-WINC sample disclaimer. Added a Simple/Advanced control switch and reset-standard-lighting action. Existing synchronized A/B preview, six geometry choices and product scale gate are retained. No remote images are stored in the repository. Targeted tests 13/13, TypeScript, targeted ESLint, script syntax, diff check, browser desktop/mobile and production build pass. Chromium loaded the Bright Nickel public reference at 2500×2500; local-upload attribution reset correctly; A/B rendered, mobile horizontal overflow 0, browser errors 0. Evidence: `/Users/a1234/.codex/visualizations/2026/12/08/material-lab-reference-workspace/`. Build has existing Browserslist, Tailwind arbitrary-class and large-chunk warnings. Only the Bright Nickel remote image was actually loaded; nine other entries are source-page links, not a preloaded image catalogue. The reference pane is session-local; external hotlinking may fail. Public examples differ in maker/process and are not factory acceptance. Actual Shank Button geometry was not available in the local browser run; scale and 20 mm measurement basis remain unresolved. M01 remains PARTIAL; Master Goal remains ACTIVE. Details and exact source citations: Master Plan §25.135.

### 2026-12-08 — M01 unconfirmed product scale guard browser evidence

Added the Lab's unconfirmed-scale state to the desktop browser scenario using a GET-only mocked product record. Selecting the 20 mm Shank Button in this state shows the confirmation requirement in both A/B views and does not render an unscaled model. Screenshot: `/Users/a1234/.codex/visualizations/2026/12/08/material-lab-reference-workspace/material-lab-unconfirmed-product-scale.png`. This is a guard test only; the actual Shank Button file was absent locally and product-specific analysis remains deferred until bulk upload per D04. Browser errors 0; focused material/reference tests 13/13, targeted ESLint, script syntax and diff check pass. Master Goal remains ACTIVE and M01 PARTIAL.

### 2026-12-08 — M01 reference label/source synchronization

Fixed the loaded reference pane so label and source edits update the displayed metadata and attribution link immediately. Invalid/non-HTTPS source text cannot become an active attribution. Replacing an online image with a local upload clears the old source link. Focused tests 13/13, Chromium online/local reference, source edit, A/B and product-scale guard checks pass; browser errors 0 and mobile overflow 0. TypeScript, targeted ESLint, script syntax, diff check and production build pass with existing warnings. Evidence: `/Users/a1234/.codex/visualizations/2026/12/08/material-lab-reference-workspace/`. M01 PARTIAL; Master Goal ACTIVE.

### 2026-12-08 — M01 clear reference metadata on removal

Removing a reference now clears its label, direct image URL and source URL as well as the preview object. Browser regression verifies synchronization, local upload, clear/reset, A/B and the product scale guard. Tests 13/13, TypeScript, targeted ESLint, browser script, diff check and build pass; browser errors 0, mobile overflow 0. Evidence remains under `/Users/a1234/.codex/visualizations/2026/12/08/material-lab-reference-workspace/`. Master Goal ACTIVE / M01 PARTIAL.

### 2026-12-08 — M01 one-click online samples for all ten WINC recipes

Added publisher-hosted direct images plus separate source-page attribution for every WINC recipe. A user action loads the selected example; remote images are not stored locally, and each is labelled as a public visual guide rather than a WINC/factory sample. Reference test suite 3/3; combined lighting/WINC/reference tests 11/11; TypeScript, targeted ESLint, browser script syntax and production build pass. Chromium loaded all ten actual remote images (dimensions recorded in Master Plan §25.139), confirmed manual URL use, A/B, local upload/removal, and mobile overflow 0. Screenshots remain in `/Users/a1234/.codex/visualizations/2026/12/08/material-lab-reference-workspace/`. Remaining M01 gaps: session-only references, provider availability/licensing, unverified factory match, curved directional brushing, and actual Shank Button qualification after bulk upload confirms its model/scale. No product data or schema changes; Master Goal ACTIVE / M01 PARTIAL.

### 2026-12-08 — M01 equal-setting public-reference comparison

Captured ten finish/reference comparisons with the same 30 mm disc, studio PMREM, 0.92 exposure and camera at 1440×900. Evidence contact sheet and individual images: `/Users/a1234/.codex/visualizations/2026/12/08/material-lab-reference-workspace/public-reference-comparisons/`; detailed observations in Master Plan §25.140. The exercise reconfirms weakly visible nickel brushing and near-black gunmetal; it also flags visible differences for antique finishes, silver and pearl. Since the source samples use unrelated processes/substrates and uncontrolled product photography, no recipe or F0 adjustment is justified. M01 remains partial; next safe technical investigation is renderer/environment inspection under identical settings, and actual-product geometry awaits bulk-upload scale confirmation.

### 2026-12-08 — M01 WINC recipe-specific lighting diagnostics

Extended the repeatable lighting sweep to include pure Studio baseline. At fixed 0.92 exposure and unchanged recipe, Chromium/SwiftShader compared standard Studio, studio plus directional key, and reduced-studio inspection across eight azimuths on Bright Nickel, Brushed Nickel and Gunmetal discs/spheres. Bright Nickel disc mean luma is 82.39 in Studio and up to 143.06 with directional light; Brushed Nickel is 230.11 in Studio and 197.69–220.56 under reduced-studio inspection; Gunmetal is 11.25 in Studio with 95.2% near-black pixels. Raising Gunmetal key intensity to 1000 creates a local highlight (peak mean 155.34) while 94.9% remains below luma 25. No exposure/F0/recipe or default-lighting change. Evidence: `/Users/a1234/.codex/visualizations/2026/12/08/winc-ten-lighting-diagnostics/`; full measures in Master Plan §25.141. Browser/shader errors 0 and mobile overflow 0. M01 remains PARTIAL pending common-environment engineering review, physical samples and actual scale-confirmed product geometry.

### 2026-12-08 — M01 optional balanced neutral Lab environment

Added a Lab-only balanced environment (surround 0.32; broad key/fill/rim 7.5/6/2) while preserving the default Studio environment and all material recipes, F0 and exposure. In identical Chromium/SwiftShader comparisons, Bright Nickel disc/sphere mean luminance changed 82.39→118.86 / 118.53→160.76; Brushed Nickel disc 230.11→235.92 while luminance standard deviation fell 42.55→33.05; Gunmetal disc 11.25→30.80 and near-black pixel ratio (<25) 95.24%→8.53%, sphere 50.65→79.75 and 60.00%→24.33%. This is an optional diagnostic, not a factory viewing standard; it improves dark-metal legibility but does not solve the overly smooth/bright nickel brushing or its warm cast. Browser verified selection, disclaimer, hidden directional controls, reset, references, A/B and mobile overflow (0). Evidence: `/Users/a1234/.codex/visualizations/2026/12/08/winc-ten-lighting-diagnostics/balanced-final-light-comparison.png` and `/Users/a1234/.codex/visualizations/2026/12/08/material-lab-reference-workspace/bright-nickel-balanced-neutral-1440x900.png`; detailed captures under `winc-ten-lighting-diagnostics/balanced-final/`. Unit tests 12/12, TypeScript and production build passed; existing build warnings remain. M01 remains PARTIAL; actual product preview remains scale-gated pending bulk-upload analysis.

### 2026-12-08 — M01 oxidation / macro browser evidence correction

Updated the curved-effects browser test for the current Simple/Advanced control levels. It now enters Advanced before accessing patina controls, sizes its fixed test viewport within the display grid, uses ordinary Macro/Exit Macro button clicks, and asserts the camera reaches 8×. With unchanged Antique Copper recipe and Studio settings, oxidation 0.44→0 changed 60,844 sphere pixels (max channel 60), 48,664 disc/bevel pixels (max 65), and 364,990 cylinder-macro pixels (max 47); cylinder grain 0.20→0 at verified 8× changed 342,762 pixels (max 60). Browser/shader errors 0. Evidence: `/Users/a1234/.codex/visualizations/2026/12/08/material-lab-oxidation-review-final/`. This verifies active procedural controls, not physical WINC matching; public images remain non-WINC visual references and actual product geometry remains scale-gated.

Extended the reference-workspace browser check to edit simple gloss/oxidation values, confirm Advanced exposes current oxide colour and distribution, then return to Simple with values preserved. The same run loaded all ten source-attributed online references and verified A/B, local upload/removal, product scale guard and 390 px mobile layout (no overflow, no browser errors). Optional manually supplied image URL was not part of this run.

### 2026-12-08 — M01 finish-reference source refinement

Replaced the Antique Brass/Copper external examples with Valley City Plating electro-oxide finish samples, Antique Silver with P.E. Guerin's silver-plated brass/hand patina example, and Pearl Nickel with a supplier example described as matte nickel plating on brass. The Lab labels each relationship as a different supplier/process and retains its non-WINC disclaimer. WINC Pearl Nickel's thin-film inputs remain explicitly experimental; published pearl-nickel examples describe matte/satin low-reflection finishes, so no factory iridescence claim is made. Evidence sources: [Valley City](https://valleycityplating.com/plating-finishes/), [P.E. Guerin](https://peguerin.com/finishes.php), [British Ironmongery](https://www.britishironmongery.co.uk/finishes/pearl-nickel/1355.htm), [Chem-Tec](https://chemtec.dk/en/pearl-nickel/). Focused reference/WINC tests 9/9; browser loaded all ten images and passed attribution, Pearl disclaimer, control-level retention, A/B, local image cleanup, scale guard and mobile layout (zero overflow/errors). Captures: `/Users/a1234/.codex/visualizations/2026/12/08/material-lab-reference-review-v2/`. No source images were copied into the repository.

### 2026-12-08 — Pearl Nickel default refinement

WINC supplied no Pearl Nickel thin-film values, so its Lab recipe starts with experimental pearl amount 0; Advanced still allows explicit experiments and identifies IOR 1.3 / 500 nm as illustrative. No owner recipe values, conductor F0 or shader changed. Controlled Chromium captures show disc R−B fell from the previously recorded 36–41 at amount 0.8 to 21–24 at amount 0. Ten online references, attribution, Simple/Advanced retention, A/B, image upload/removal, scale guard and mobile layout passed (0 browser errors/overflow). Focused tests 9/9, TypeScript, targeted lint and build pass with existing warnings. Evidence: `/Users/a1234/.codex/visualizations/2026/12/08/nickel-neutrality/pearl-default0/` and `/Users/a1234/.codex/visualizations/2026/12/08/material-lab-reference-review-v3/`; details in Master Plan §25.145. Factory visual acceptance, nickel grain quality and scale-confirmed product mapping remain pending.

### 2026-12-08 — Brushed Nickel viewing and cylinder mapping

At unchanged 0.92 exposure, Studio disc preview had mean luminance 230.11, luma SD 42.55 and 48.36% near-white pixels; Balanced raised near-white to 83.43%. Directional Inspection across eight angles had no near-white pixels and luma SD 48.52–50.86; it is now explicitly described as a diagnostic inspection condition, not factory lighting. On the 30 mm engineering cylinder, linear brushing toggles changed 67,118 normal-view pixels and 343,141 pixels at verified 8× macro; browser/shader errors 0. Pixel differences prove renderer binding only, not WINC visual match. The Lab now explicitly says the cylinder validates axial brushing and does not validate arbitrary curved-product Ring mapping. Evidence: `/Users/a1234/.codex/visualizations/2026/12/08/nickel-neutrality/brushed-nickel-lights/` and `/Users/a1234/.codex/visualizations/2026/12/08/nickel-neutrality/brushed-nickel-cylinder/`; detailed results Master Plan §25.146. Physical sample review and normal-distance brush appearance remain open.

### 2026-12-08 — device-local Lab reference library

Added explicit save/load/remove for reference comparisons in IndexedDB. Uploaded local images stay in the current browser profile and are not transmitted; online entries retain only HTTPS image/source URLs and remain hosted remotely. Chromium verified both an online Bright Nickel reference and an uploaded local PNG survive reload with attribution/label intact, then deleted both saved entries. The full reference flow still loads all ten curated images, supports A/B and Simple/Advanced, and has zero browser errors/mobile overflow. Focused tests 9/9, TypeScript, targeted ESLint and production build pass with existing warnings. Evidence: `/Users/a1234/.codex/visualizations/2026/12/08/material-lab-reference-review-v4/`; implementation in `calibrationReferenceStore.ts`, UI in `MaterialCalibration.tsx`, browser scenario `calibration-reference-workspace.mjs`. Storage is per browser profile/origin; no cloud sync, database or Storage bucket was added.

### 2026-12-08 — Lab colour paste controls

Replaced native-only Lab colour inputs with a synchronized swatch and pasteable HEX/RGB/Pantone field. It resolves the existing known Pantone coated approximation subset only; unknown codes report an error and do not alter the recipe. Metals retain explicit F0/reflectance-tint labels while chart HEX stays separate. Unit tests 4/4; Chromium verified HEX, RGB, Pantone, swatch sync and invalid-code non-mutation, then repeated all ten references, local/online image reload, A/B and mobile checks (0 browser errors/overflow). TypeScript and targeted ESLint pass. Evidence: `/Users/a1234/.codex/visualizations/2026/12/08/material-lab-reference-review-v5/`; files `CalibrationColourControl.tsx`, `calibrationColourInput.ts`, `MaterialCalibration.tsx`. Full details in Master Plan §25.148.

### 2026-12-08 — Ten-recipe Lab regression

Replaced the obsolete 135-selectable-finish browser assertion with `scripts/e2e-local/calibrate/calibration-winc-recipes.mjs`, which verifies exactly the ten approved WINC recipe IDs, baseline identity restore, custom edit identity/no CYC code, Undo availability and mobile overflow (0). Chromium/SwiftShader passed without browser errors. Focused Lab tests 13/13, TypeScript, targeted ESLint and production build passed; existing Browserslist, Tailwind utility and chunk-size warnings remain. Evidence/screenshot: `/Users/a1234/.codex/visualizations/2026/12/08/material-lab-reference-review-v5/`. No material values or official records changed; M01 remains partial.

### 2026-12-08 — Curved product-local linear brushing

Added derivative-filtered XYZ groove projection and tangent-projected anisotropy to the shared Lab material compiler's volume mapping. Controls now expose only live linear brushing and disclose its fixed model-local XY direction, no circular brush, and anisotropy fade near the normal-alignment singularity. A 30 mm Brushed Nickel sphere browser run confirmed measurable pixel response to on/off, direction, depth, pitch and anisotropy; three orbit views and exact 8× macro camera restoration passed with no browser/shader errors. Measurements and screenshots: `/Users/a1234/.codex/visualizations/2026/12/08/curved-brush-review/`; full details Master Plan §25.150. Tests 19/19, TypeScript and targeted ESLint pass. Factory quality and actual scale-confirmed product meshes remain unqualified.

### 2026-12-08 — Continuous patina field and public reference review

Changed the shared compiler's patina lattice to a 0.08–0.88 mm mapping and made oxide texture channel G a deterministic, periodic four-octave value-noise field. The Lab now shows the effective millimetre cell scale for the selected spread value, using the same contract as the shader. This removes the prior broad/cloudy or pixel-speckled appearance on small curved previews without changing recipes, F0, oxide coverage, grain channel, lighting or BRDF blending. Added scale-contract, deterministic-generation and texture-wrap continuity assertions. Ten WINC finishes rendered on disc and sphere, with Pearl checked at three angles and no browser/shader errors. Focused material tests 20/20, TypeScript, touched-file ESLint and Chromium reference-workspace flow passed; production build passed with existing Browserslist, Tailwind utility and large-chunk warnings. Chromium loaded all ten public reference images and verified attribution, A/B, local library, product-scale gate and 390 px mobile layout. The owner requested cleanup of screenshot output after verification; captures were deleted while the repeatable test sources and measurements remain. External source descriptions reinforce that Cisal's brushed nickel uses delicate directional texture, Valley City's antique copper/brass uses hand highlights and lacquer, and British Ironmongery's pearl nickel is dull/matte with a yellow hint; all are non-WINC references. The new procedural patina still does not implement hand-highlighted relief or lacquer. WINC visual acceptance, actual product scale/mapping and production Editor adoption remain open; M01 remains partial. See Master Plan §25.151.

### 2026-12-08 — Selectable, scale-gated Material Lab product preview

Replaced the fixed Shank Button sample selector with a searchable selector over active public catalogue products that have stored models. The UI explains the public/active/model requirements and confirms scale is required. Model files are loaded through the existing public `product-models` path. The product list loads in 250-row pages on demand to avoid a fixed result cap after bulk upload. The preview refuses to render unless CMS scale status is confirmed and the scale factor is valid; successful previews display their maximum physical extent in millimetres. Chromium's mocked Shank Button stays withheld as unconfirmed; a separate confirmed OBJ fixture loads at 20.00 mm through the same parser and scale path. No catalogue record, product asset, schema, storage object or scale was changed. Focused unit tests 23/23, TypeScript, targeted ESLint, browser reference/product flow and production build pass with existing warnings; browser/shader errors 0 and mobile overflow 0. Screenshot outputs were deleted after verification per owner request; E2E source is retained. This does not qualify any actual WINC product: D04 still requires batch upload and review before product binding or scale confirmation. Master Goal ACTIVE; M01 PARTIAL. See Master Plan §25.152.

### 2026-12-08 — Owner-approved online finish-match target

The owner approved the ten linked online images as the appearance targets for this phase's digital finish matching; WINC physical samples are not a prerequisite for this goal. The Lab labels each as an owner-selected online appearance target and keeps source/process details visible. A common neutral finish-match environment is now the default and Reset match conditions restores it; Editor Studio remains available as an alternative. The default 30 mm sample framing now uses 82.1% of the desktop viewport canvas height without touching its edge. Ten same-condition comparisons are recorded in Master Plan §§25.153–25.154: all ten are configured, but none is yet marked fully visually matched; specific remaining gaps are listed there. The complete Chromium Lab flow passed: all ten online images, A/B and reference persistence, 0 mobile overflow/browser/shader errors, product page offsets 0/250 on-demand, unconfirmed-scale refusal and confirmed 20.00 mm OBJ fixture rendering. No screenshot retained per owner request; no product/catalogue/schema/database changes.

Follow-up: the shared renderer has an optional physical-scale micro-roughness input (default 0 for older schema-v1 recipes and CYC-0031) exposed in Advanced → Microtexture, plus image-guided digital starting values for the ten WINC Lab recipes. Planar linear brushing stretches the packed grain along the supplied brush direction. A per-recipe `softCoverage` patina mode makes the age-controlled oxide mask legible while legacy recipes retain the original linear oxidation blend; CYC-0031 stays on the compatibility mode. Targeted browser comparison, 20 G1/R5/WINC tests, TypeScript, `git diff --check` and production build passed; all ten online references loaded with zero browser/shader errors. The latest comparison still marks all ten finishes as visually unmatched; exact per-finish findings and the 79,446-channel oxidation test are in Master Plan §25.156. Existing build warnings remain.

### 2026-12-08 — Rose Gold brushing and Antique Silver edge patina

The Rose Gold digital preview now uses circular brushing to align with its selected radial-brushed online target; supplied Ring=0 remains unchanged. Antique Silver uses edge patina to represent the aged rim in its target. Both changes affect the digital rendering mapping only and do not imply factory approval. Visual review found Rose Gold remains too dark/brown and Antique Silver still lacks the target's center/rim contrast and ornament. Focused WINC/material tests 20/20, TypeScript, reference-workspace Chromium flow, mobile layout and current production build pass; all ten references load with zero browser/shader errors. The run verified paging offsets 0/250, the product-scale gate and the confirmed 20 mm OBJ fixture. Build warnings remain for outdated Browserslist data, ambiguous Tailwind utilities and large chunks. See Master Plan §25.157; M01 remains ACTIVE/PARTIAL, with none of the ten marked visually matched.

### 2026-12-08 — Full reference retest and shared-lighting investigation

Re-ran the current Chromium Lab flow: all ten online references loaded, A/B/reference persistence and public product paging at offsets 0/250 passed, the unconfirmed-scale gate and confirmed 20.00 mm OBJ preview behaved correctly, mobile overflow was 0, and browser/shader errors were 0. The same run measured 66,958 changed pixels for micro-roughness 0→0.4 and 79,446 changed RGB channels for Antique Copper age 0→0.44. Controlled parameter probes found clearcoat up to 0.6 made only subtle visible differences on Antique Brass/Copper, while Gunmetal Tone +0.3 did not resolve its dark appearance. A common neutral-lighting investigation is now the next step; do not alter per-finish lights, supplied values or conductor F0 to compensate. Details in Master Plan §25.158. M01 stays ACTIVE/PARTIAL and no finish is marked matched.

### 2026-12-08 — Common-lighting matrix and Gunmetal digital tone fit

Compared the Neutral finish-match and Editor Studio environments on all ten 30 mm discs with one camera/exposure. Neutral luma confirmed Gunmetal is too dark (median 26) while Brushed Nickel is near white (median 246.6; 73.51% near-white pixels); Editor Studio darkened the metals further. No global lighting change was made. A same-condition Gunmetal Tone sweep found +0.60 brings sample disc midtone values to RGB 64–75, close to the central values in the selected online PVD sample. The preset now starts with this explicitly disclosed digital-only tone adjustment; the original conductor F0, chart HEX and supplied R/A/Ring/Grv/Age remain intact. Focused tests 20/20, TypeScript, full reference-workspace Chromium flow, responsive check and production build pass. The browser check confirms sphere rendering at the same tone. No source screenshots retained; see Master Plan §25.159. Other nine presets and final visual acceptance remain open.

### 2026-12-08 — Bright Nickel limited lightness refinement

With lighting/exposure fixed, Bright Nickel's baseline disc region sampled about RGB 120–122/114–115/103–104 against about 199–204/187–194/177–184 in the central material area of its selected online image. Tone +0.40 raises the preview while preserving the warm cast; +0.60 and +0.80 shift it too far toward neutral gray. The preset now starts at +0.40 and labels this as a digital-only adjustment after the stored nickel F0 baseline. F0, chart HEX and supplied R/A/Ring/Grv/Age remain unchanged. The remaining brightness gap is substantial. Focused tests 20/20, TypeScript, ten-reference Chromium flow, responsive checks and production build pass; browser/shader errors and mobile overflow are 0. See Master Plan §25.160. M01 remains partial.

### 2026-12-09 — Antique Copper digital hue and patina refinement

The selected Valley City Plating online comparison image shows broadly even copper surfaces, so Antique Copper keeps its tested continuous `linearBlend` patina mode. A second bounded tint sweep under the same disc/camera/neutral-studio conditions found #E5E9E5 with tone -1 closest by sampled RGB distance to the image crop; the Lab discloses the digital-only tint separately from the WINC HEX/F0/recipe inputs. The original WINC #573629, copper F0, R/A/Ring/Grv/Age and official identities are unchanged. Focused G1/R5/WINC/chart/reference tests pass 30/30; TypeScript, diff check, production build and Chromium ten-recipe flow pass. Chromium confirms all ten recipes enabled, copper tint/tone/F0, baseline identity restore, custom identity without CYC code, and no 390 px mobile overflow or browser/shader errors. The refreshed 40-frame common-environment matrix shows Copper medians 128.3/60.8 (Neutral/Studio) on disc and 113.2/76.4 on sphere; Brushed Nickel remains 246.6/243.8 and Gunmetal 66/29. This is a closer numerical fit to one unrelated supplier photo, not a physical or WINC factory match. Full limits and measurements are in Master Plan §§25.163 and 25.167; M01 remains ACTIVE/PARTIAL.

### 2026-12-09 — Material Lab product pagination qualification

Reviewed the 250-row `useEditorProductsWithModels` infinite query and strengthened the existing Chromium reference-workspace flow from a two-page case to 502 distinct mocked public products across offsets 0, 250 and 500. The test confirms each page boundary, all 502 IDs unique, no fixture omissions, and final-page exhaustion, then rechecks the unconfirmed-scale preview block and confirmed 20 mm OBJ render. The complete Lab browser flow passed: ten references and attribution, color input, oxidation, A/B and reference persistence, mobile overflow 0, browser/shader errors 0. `node --check` passed. No application, schema, catalogue or product data changed. This is deterministic pagination behavior evidence, not an audit of live production catalogue contents. Full report: Master Plan §25.168; M01 remains ACTIVE/PARTIAL.

### 2026-12-09 — Legacy neutral calibration source audit

Inspected historical `render-calibration.mjs`, the September 48/48 checkpoint source, current Lab renderer setup and the old `STATUS.md` table. The checkpoint code already used three.js r162, NeutralToneMapping, sRGB, 0.92 exposure and the original procedural studio; the adjacent status table's HDRI / 1.0 / roughness 0.5 values are stale for that checkpoint. The old run staged/updated a real catalogue product through an admin client and measured a 5×5 model-center median; it must not be run as-is because it writes product data. Current diagnostics instead use Lab-generated geometry, its 35°/24° camera and center-pixel sampling. The comparisons are non-equivalent, so the residual mismatch is not yet evidence of a regression. No database or app settings changed. Next create a database-free read-only fixture that aligns geometry, model-fit camera and measurement footprint. Master Plan §25.169.

### 2026-12-09 — Brushed Nickel tint sensitivity and restraint

Under the fixed shared Neutral studio, Brushed Nickel still reads near-white versus the neutral-gray selected Cisal image. A gray reflectance tint #808080 brings its preview face to mean RGB [192,185,173] against a sampled image center near [189,187,183], but that tint would reduce the effective conductor F0 to about 22% of the existing nickel family values. Rejected as an implausible reflectance compensation; no preset values changed. Micro-roughness up to 0.5 and grain strength up to 0.5 produce only subtle normal-view texture. This points the next investigation to shared environment/PMREM response and realistic directional texture, tested across all ten finishes together. Details in Master Plan §25.162. M01 remains ACTIVE/PARTIAL.

### 2026-12-09 — Shared environment matrix and Brushed Nickel tone probe

Added `scripts/e2e-local/calibrate/winc-shared-environment-matrix.mjs` to compare all ten current recipes on disc and sphere under the same Neutral and Editor Studio environments at exposure 0.92. The repeatable Chromium run passed 40 render frames with zero browser/shader errors. Editor Studio lowered all disc medians but left Brushed Nickel at 243.8 (42.0% near-white) while driving Antique Copper to 63.1 and Matt Black to 23.8; Neutral had Brushed Nickel 246.6 (73.5% near-white), Copper 130.3 and Matt Black 43.9. Sphere medians also differ substantially from discs, confirming reflection geometry matters. A Brushed Nickel Tone sweep from -1 to +0.4 measured median luma 232.1–248.6 against the selected image center near RGB [189,187,183], so Tone alone does not fix it. No common lighting, recipe or F0 changed. Full per-finish matrix and next PMREM diagnostic are in Master Plan §25.163. M01 remains ACTIVE/PARTIAL.

### 2026-12-09 — Temporary common PMREM candidates rejected

Added optional browser-only PMREM response overrides to the shared environment matrix script. The `narrow-low` candidate brings Brushed Nickel disc to median 184.8 with 1.4% near-white pixels, but makes Gunmetal 94.7% near-black (median 16), Antique Copper median 28.9 and Matt Black median 5. The `mid-neutral` candidate leaves Brushed Nickel at median 242.8 / 32.6% near-white and shifts Copper to 65.1 / Matt Black to 20.8. Each variant rendered all 40 cases with zero browser/shader errors. Both are rejected as common defaults; no production lighting or recipes changed. Next fixture a calibrated neutral-gray/chrome-ball response to diagnose radiance encoding/tone mapping before tuning PMREM. See Master Plan §25.164; M01 remains ACTIVE/PARTIAL.

### 2026-12-09 — Shared renderer neutral-response fixtures

Added `scripts/e2e-local/calibrate/winc-neutral-response-fixtures.mjs`, which creates #808080 dielectric and high-F0 polished-silver proxy assignments through the actual Lab controls, then measures front-center output on disc and sphere in Balanced and Editor Studio environments. The eight-case Chromium/SwiftShader run passed with zero browser/shader errors. The gray disc measured [153,153,153] under Balanced and [119,119,119] under Editor Studio versus the existing STUDIO comment target [128,128,128]; geometry/environment materially change the silver reflection distribution. These are screen-space probes, not physical colorimetry or a chrome-ball measurement. No app recipes, PMREM, exposure, or production settings changed. Next isolate tone-mapping and PMREM response before any global lighting adjustment. Details in Master Plan §25.165.

### 2026-12-09 — Tone-mapping and PMREM isolation

Added `scripts/e2e-local/calibrate/winc-render-pipeline-diagnostic.mjs` using the installed Three.js r162 browser renderer and the same Lab studio and render settings. Linear unlit #808080 and #C0392B round-trip exactly to their sRGB bytes, while NeutralToneMapping changes unlit colors; PBR #808080 measures [119,119,119] with Editor Studio PMREM and [153,153,153] with Neutral PMREM. No-environment PBR is black; the silver high-F0 sphere reflects the environment. This shows correct sRGB transfer and isolates the discrepancy to tone mapping/PMREM or historical fixture conditions, without yet identifying which old condition produced the documented target values. Nothing in production changed. Next reproduce the original calibration harness and geometry/config before touching exposure or global lighting. Details in Master Plan §25.166.

### 2026-12-10 — Live reference image clarity audit

Reopened all ten selected online references in the actual local Lab at 1440×900. All loaded at native sizes (600–2500 px wide) and were visibly inspected in the rendered reference pane. Image sharpness is sufficient for broad appearance comparison. Antique Silver's embossed relief and Pearl Nickel's mixed hardware/wood background make those two weaker for flat-surface/pearl-specific calibration; a same-handle Pearl Nickel comparison in the Forme catalogue is a candidate supplement, not yet selected. No target or recipe changed. Full assessment and source links: Master Plan §25.171. Goal continues; next compare supplemental Pearl Nickel and flatter Antique Silver references in the Lab.

### 2026-12-10 — A&H Brass flat-disc Antique Silver candidate

Loaded the A&H Brass Antique Silver 400×400 image into the actual Lab using its direct HTTPS field. This source describes a 50 mm round finish disc and silver-plated brass oxidized and hand-burnished, so its geometry and finish appearance are a stronger comparator for the Lab's circular disc than the currently selected embossed medallion. The candidate was compared beside the unmodified Lab disc; it was not saved or substituted for the existing source. Browser/shader errors were 0. Details and limits: Master Plan §25.172; no recipe or persistent state changed.

### 2026-12-10 — Selectable Antique Silver supplemental reference

Added the A&H Brass flat-disc image as an optional alternate for WINC Antique Silver while retaining P.E. Guerin as the primary image. In the Lab, users can switch targets without altering the recipe, save the chosen image locally with its source attribution, and distinguish it as a third-party digital appearance reference. Focused unit/browser coverage verifies attribution, switching, persistence controls and unchanged recipe identity. Details and qualification limits: Master Plan §25.173. M01 remains active; this supplier image is not a WINC sample or factory acceptance.

### 2026-12-10 — Pearl Nickel supplemental image

Initially added the British Ironmongery Pearl Nickel handle photo as an optional alternate; its 940×627 image loaded in Chromium, but wood background and two different reflection angles limited its usefulness. It was superseded by the cleaner Forme N16 reference in the next entry; the original British Ironmongery primary target and recipe remain unchanged. Historical assessment: Master Plan §25.174.

### 2026-12-10 — Pearl Nickel cleaner single-product digital reference

Replaced the supplemental Pearl Nickel alternate with the 660×660 Forme Olimpia N16 single-handle image on a white background. The image visibly offers cleaner broad-hue and soft-highlight comparison than the previous wood-background pair, but is a retail image of a different geometry with uncontrolled product lighting; it cannot isolate or validate angle-dependent pearl response. Kept the original primary target and recipe. Direct browser confirmed image dimensions; deterministic ten-recipe browser coverage tests URL, source attribution, limitation text and switching back to primary. Focused tests 11/11, TypeScript, build, pagination/reference flow and mobile checks pass. See Master Plan §25.175. Third-party digital reference only; not a WINC sample.

### 2026-12-10 — Pearl Nickel digital tint and lightness refinement

Compared the Pearl Nickel start and bounded digital tint/tone options under the same 30 mm disc, camera, neutral studio and exposure beside Forme N16. The selected digital tint `#E6EFFF` neutralizes the warm nickel F0 by linear channel multiplication; tone +0.10 adds a small OKLab lightness lift. Original chart HEX `#BFC1C2`, nickel F0 and R/A/Ring/Grv/Age remain intact. Pearl/film response stays at 0 because a single still cannot establish angle-dependent interference. This is a broad digital appearance improvement only, not colorimetry or a WINC physical match. Master Plan §25.176 records the recipe math, source, comparison and limits.

Historical recipe state only: the cool `#E6EFFF` tint was superseded on 2026-12-11 by neutral `#FFFFFF` after comparing the actual Croft image across the disc and sphere. Current measurements and verification: Master Plan §25.211.

### 2026-12-10 — Gunmetal reference review and Lab/pagination retest

Re-sampled identical Chromium/SwiftShader side-by-side captures for the existing Gunmetal Tone values. On the disc-face annulus, `+0.60` measured median RGB `[67,67,67]` versus `[62,59,62]` for the owner-selected online image (median-channel MAE 6.0); `+0.80` measured `[81,81,81]` (MAE 20.0), and `+1.00` `[96,96,96]` (MAE 35.0). Retained `+0.60`; no F0, recipe baseline, lighting or exposure change. This supports broad image-guided graphite lightness only, not a WINC factory or calibrated reflectance match. The reference-workspace E2E fixture previously used an ineffective 1×1 PNG and did not actually prove manual image load. Replaced it with a valid 2×2 PNG and made image load an asserted criterion. Latest run passes all ten curated reference loads, manual reference image load, online/local reference persistence, 502 unique mocked products across offsets 0/250/500 with zero duplicates/omissions, unconfirmed-scale block, confirmed 20.00 mm OBJ preview, mobile overflow 0 and browser/shader errors 0. Ten-recipe browser flow passes all selectable, baseline/custom identity and mobile checks; focused unit tests pass 11/11. Details: Master Plan §25.177. M01 remains ACTIVE/PARTIAL; no production data or product scale changed.

### 2026-12-10 — Brushed Nickel cylinder mapping and macro retest

Reran the 30 mm engineering-cylinder scenario under directional inspection lighting. Linear brushing on/off changed 108,698 pixels at normal view and 342,401 pixels at 8× macro (884×390 canvas); both views passed the scenario's minimum-change assertions with zero browser/shader errors. This confirms the effect is bound and visible in the tested cylindrical mapping; it does not establish the selected supplier image's exact directional orientation or arbitrary product support. Recipe/F0, scale and default lighting remain unchanged. Temporary screenshots were cleaned automatically. Master Plan §25.178; M01 remains ACTIVE/PARTIAL.

### 2026-12-11 — Curved finish effect bindings

Retested Antique Copper oxide coverage on sphere, disc/bevel and cylinder, plus cylinder grain at 8× macro; changed-pixel counts were 104,068, 82,245, 371,280 and 362,641 respectively, all passing explicit thresholds. On the Brushed Nickel sphere, brushing, angle, groove depth, pitch and anisotropy changes affected 102,167; 102,878; 13,381; 69,596; and 99,429 pixels respectively. Three orbit poses changed and Macro 8× exit restored the exact prior camera. Both current Chromium/SwiftShader runs had zero browser/shader errors. These verify live renderer binding on the exercised fixtures only; arbitrary product-surface mapping and factory physical response remain unqualified. No recipe or catalogue values changed; screenshots were not retained. See Master Plan §25.179.

### 2026-12-11 — Antique Brass digital lightness fit

Compared the current Antique Brass disc with the selected Valley City Plating image under the same Lab neutral studio and 0.92 exposure. The fixed face-region median moved from `[179,163,116]` at Tone 0 to `[149,135,91]` at `-0.40`, close to `[148,136,96]` in the image's central flat plate crop; `-0.20` and `-0.60` were farther by the same median-channel metric. Set digital-only Tone `-0.40`; source F0 `[0.91,0.778,0.423]`, WINC HEX, R/A/Ring/Grv/Age remain unchanged. The web page describes brass electro-oxide, hand highlighting and lacquer and notes hand-process tone variability; its sample is still another supplier's product, not a WINC sample. Focused 11/11 tests, ten-recipe browser flow, typecheck and production build pass. Oxide mottling and product geometry still differ, so status is partial. Full comparison: Master Plan §25.180.

### 2026-12-11 — Rose Gold digital tint, source caveat and brush sweep

Reviewed the selected Ma Salle de Bain source and confirmed it explicitly calls its circular sample image non-contractual and says the supplied sample is rounded rectangular. The Lab now displays this caveat and limits its use to broad hue/radial-brush comparison. At fixed geometry/camera/lighting/exposure, a small digital tint `#FFF7F5` plus Tone `+0.10` gave the lowest tested median-channel error (8.67) against the screenshot crop, versus 11.67 at the white/zero baseline; larger Tone-only lifts became gray and worse. Increasing anisotropy above the owner value produced a spoke/star highlight unlike the finer reference texture, so it was rejected. The digital start preserves WINC F0, HEX and R/A/Ring/Grv/Age. Focused tests pass 12/12, ten-recipe Chromium flow passes, TypeScript and diff checks pass; source caveat is asserted. Still partial: visible preview hue/lightness and radial brush structure differ. Master Plan §25.181.

### 2026-12-11 — Shiny Light Gold reference suitability

Reviewed Atomic PVD's #4 Gold image in the current Lab at 1440×900. It is partially suitable: clear gold PVD and linear-brush cues, but the vendor describes linished gold on stainless sheet; the tilted, shadowed image and green/tan cast make it weak as a hue/gloss standard for WINC Shiny Light Gold. Preserved all owner recipe values and kept the current reference. Updated the Lab capture at `/Users/a1234/.codex/visualizations/2026/12/08/material-lab-reference-workspace/public-reference-comparisons/WINC-SHINY-LIGHT-GOLD.png`. Re-ran the full reference/pagination browser flow: all ten curated images loaded, 502 mocked models paged at offsets 0/250/500 with no duplicates or omissions, unconfirmed scale remained blocked, confirmed 20.00 mm fixture rendered, mobile overflow 0, and browser/shader errors 0. Details and limitation: Master Plan §25.182. M01 remains partial; no online image is treated as a WINC factory sample.

### 2026-12-11 — Shiny Light Gold brushing alternate and source-note correction

Loaded the Hidayath Brushed Gold PVD image (700×700) in the Lab. Added it as an optional grain-only comparison; the close-up shows linear brushing more clearly, but its yellow cast and tight crop make it weak for hue/gloss, and the supplier says on-screen PVD colours are approximate. Atomic PVD remains the primary image. Fixed the reference panel so source/process notes follow the currently displayed image instead of staying on the primary when an alternate or manual image is active. Updated capture: `/Users/a1234/.codex/visualizations/2026/12/08/material-lab-reference-workspace/public-reference-comparisons/WINC-SHINY-LIGHT-GOLD-HIDAYATH-candidate.png`. Reference/WINC unit tests 13/13, ten-recipe browser flow, full reference/pagination browser flow (502 unique mocked models, offsets 0/250/500), TypeScript, production build and `git diff --check` pass; live image load at 700×700 and browser errors 0. No recipe/F0 changes; neither supplier photo is a WINC factory sample. Details: Master Plan §25.183.

### 2026-12-11 — Bright Nickel polished-plaque supplemental reference

Added the Lamberts London 250×250 polished Bright Nickel plaque thumbnail as a selectable alternate; the Fiona McDonald image remains primary. The source identifies nickel on 6082 aluminium, says Bright Nickel has silver-white/golden undertones, and distinguishes polished, satin and matt finish variants. In the Lab, the thumbnail shows a useful bright-to-dark reflection but is too small and lighting-dependent for a colour standard. The Lab loads it live and switches its source note without stale metadata. Capture: `/Users/a1234/.codex/visualizations/2026/12/08/material-lab-reference-workspace/public-reference-comparisons/WINC-BRIGHT-NICKEL-LAMBERTS-candidate.png`. Focused reference/WINC tests 14/14; ten-finish browser flow, TypeScript and production build pass. Build retains existing Browserslist/Tailwind/chunk warnings. No WINC recipe, F0, lighting, exposure or product data changed. Bright Nickel remains partial. Detail and limits: Master Plan §25.184.

### 2026-12-11 — Bright Nickel bounded digital tone refinement

Under a fixed 30 mm disc, 35°/24° camera, neutral studio and 0.92 exposure, the Fiona McDonald image's visible plate crop median was `[199,189,180]`; rendered medians were `[150,143,131]` at Tone +0.40, `[153,146,135]` at +0.45, `[157,150,138]` at +0.50 and `[158,154,147]` at +0.55. +0.60 and +0.80 became near-neutral `[158,158,158]`. Set Bright Nickel's digital Tone to +0.55 as a brightness/hue compromise; preserved raw F0, HEX and all WINC R/A/Ring/Grv/Age. Synchronized A/B capture: `/Users/a1234/.codex/visualizations/2026/12/08/material-lab-reference-workspace/public-reference-comparisons/WINC-BRIGHT-NICKEL-tone-ab.png`. Substantial brightness gap remains; no physical WINC match is claimed. Full method/limits: Master Plan §25.185.

### 2026-12-11 — Material Lab reference and pagination regression retest

Reran `node scripts/e2e-local/calibrate/calibration-winc-recipes.mjs` and `node scripts/e2e-local/calibrate/calibration-reference-workspace.mjs`. Ten recipes remain selectable; all ten curated online images loaded; reference attribution/saving, A/B, material control effects, product scale gate and confirmed 20 mm fixture path passed. The pagination mock returned 502 unique fixture rows across offsets 0/250/500 without duplicates or omissions. Browser/shader errors: 0; mobile document width: 390 px for a 390 px viewport. This is a client-pagination mock result, not live catalogue verification. No source/application or recipe changes were made; updated detailed evidence and image suitability limits in Master Plan §25.186. The online Copper image remains a broad appearance guide only, not a WINC physical sample.

### 2026-12-11 — Matt Black alternate reference and Bright Nickel photo review

Added Klos up!'s isolated textured Noir 9005C chip as an optional Matt Black comparison; kept Watermark Designs as primary and did not change the recipe. The Chromium flow verifies source-note switching, image load (`naturalWidth > 0`), accessible label and return to primary. Unit references 10/10; ten-recipe browser flow, TypeScript, production build and `git diff --check` passed. Build warnings are unchanged. Reviewed the owner's attached two-handle photo: useful to illustrate environment reflections, but ambiguous between different finish types and strongly warmed by its wood background, so not a Bright Nickel color target. No attachment copied to repository. Full findings: Master Plan §25.187.

### 2026-12-11 — Live public product pagination

Inspected the public Products query (exact count, 24-row PostgREST range and last-page control) and added `scripts/e2e-local/calibrate/live-public-product-pagination.mjs` for repeatable read-only live verification. Run against the configured local Vite/Supabase environment: 60 products across `[24,24,12]`, 60 unique detail paths, no duplicates, Next disabled on page 3, browser errors 0. Script emits aggregate counts only. This complements, but does not replace, the mocked 502-row range test; it covers the public catalogue, not brand-scoped or authenticated admin results. Details: Master Plan §25.188.

### 2026-12-11 — Brushed Nickel reference and fine-grain refinement

Added an optional Future Glass isolated Brushed Nickel swatch, preserving the existing primary image and labeling its process/substrate as third-party comparison only. A fixed-setup renderer sweep supported a bounded digital `microRoughness` start of `0.35` (from `0.20`) for more visible fine grain; owner HEX, F0 and R/A/Ring/Grv/Age values remain unchanged. `grainStrength` up to `0.20` did not create measurable normal-view grain at the tested resolution and was not used as compensation. Focused tests pass 16/16; ten-finish browser flow passes, including alternate load/switch-back, baseline/custom identity, mobile width and zero browser errors. Updated screenshot: `/Users/a1234/.codex/visualizations/2026/12/08/material-lab-reference-workspace/public-reference-comparisons/WINC-BRUSHED-NICKEL-FUTURE-GLASS-candidate.png`. Method and measured deltas: Master Plan §25.189. The image is not a WINC physical sample; Brushed Nickel still appears too uniform/bright at normal distance and remains partial.

### 2026-12-11 — Matt Black textured-chip grain comparison

Loaded the Klos up! textured RAL 9005 chip and compared it with the same neutral-lit 30 mm disc. A bounded digital `grainStrength: 0.40` produces fine visible texture in the shared renderer; `0.20` was barely visible and `0.60` was stronger than needed. Preserved owner HEX, R/A/Ring/Grv/Age, dielectric state and micro-roughness. The Lab now validates the source link against the active alternate image, avoiding the stale primary-link mismatch. Focused tests 16/16, ten-finish Chromium flow, TypeScript and production build pass. See Master Plan §§25.189–25.190 for exact renderer deltas. Third-party appearance only; no WINC physical match is claimed.

### 2026-12-11 — Antique Brass patina-scale comparison

Compared the online Valley City Plating sample with the same neutral-lit 30 mm disc at Patina spread 0.30/0.50/0.70/0.90. Increasing the physical patch-cell scale made the pattern broader but changed face luma and did not establish a better cross-product appearance fit. Kept the existing 0.30 spread, Age/coverage 0.65 and digital Tone −0.40; no recipe change. The third-party page describes an electro-oxide, hand-highlighted, lacquered brass example and warns of hand-process color variation, so it cannot establish WINC match values. Full measurements and limits: Master Plan §25.191.

### 2026-12-11 — Pearl Nickel reference and thin-film qualification

Added Broughtons' isolated Croft 6410 Pearl Nickel knob as a selectable third-party alternate, preserving the British Ironmongery primary and Forme alternate. Its 800×800 image loads in Chromium and source attribution follows the active image. Fixed-condition Three.js sphere sweeps proved iridescence responds to amount and view angle, but even low settings add cool color variation not supported by the muted/yellow-pearl retail references; left Pearl response off by default and retained Advanced controls for exploration. Tests pass 17/17, ten-finish E2E, TypeScript and build pass. Full measurements, sources and limits: Master Plan §25.192. This is digital appearance guidance only, not a WINC sample.

### 2026-12-11 — Antique Silver alternate reference verified live

Loaded Antique Silver's P.E. Guerin primary and A&H Brass alternate in the actual Lab under identical disc, camera, studio and exposure settings. The primary loaded at 600×600 and A&H at 400×400 (`HTTP 200`, real JPEG decode); page and shader errors were zero. A&H's image shows fine brushed silver and pronounced dark concentric edge patina, useful for qualitative disc comparison. The current disc preview does not reproduce those clear dark rim bands; no recipe or lighting values were changed because supplier process, substrate and photo lighting remain different. Captures are in `/Users/a1234/.codex/visualizations/2026/12/08/winc-10-recipes-curved-effects/public-reference-comparisons/`. Full comparison and limitations: Master Plan §25.193. Neither image is a WINC factory sample or standard.

### 2026-12-11 — Gunmetal tone range checked against online target

With the PVD Technologies sample, 30 mm disc, default camera, neutral studio and exposure fixed, measured the current digital tone 0.60 against 0.75/0.90/1.00. Mean luma rose 71.09→82.06→92.89→100.12; the current value visually remains closest to the dark-charcoal target, while 0.90 and 1.00 are too light. Kept 0.60 and all owner inputs/F0 unchanged. Chromium rendered all four values with zero page errors. Evidence and method are in Master Plan §25.194; current reference comparison screenshot is `/Users/a1234/.codex/visualizations/2026/12/08/winc-10-recipes-curved-effects/public-reference-comparisons/WINC-GUNMETAL-tone-0.60-reference-1440x900.png`. This third-party image is not a WINC sample.

### 2026-12-11 — Antique Copper digital hue refinement

Compared digital F0 tints against the Valley City Plating copper-oxide image under fixed Lab conditions. Replaced the overly pink `#E5E9E5` digital tint with the restrained neutral-green `#D0D8CC`; stronger green candidates became olive and plain neutral stayed pink. Kept WINC HEX, copper F0, R/A/Ring/Grv/Age, tone, oxidation and common lighting unchanged. Focused WINC tests 5/5, ten-recipe Chromium flow, TypeScript, production build and `git diff --check` passed. The preview is closer in broad brown-copper hue, but supplier process/geometry and photo differences remain; this is not a WINC sample match. Full evidence and limits: Master Plan §25.195.

### 2026-12-11 — Shiny Light Gold alternate swatch and digital surface refinement

Added Franz Viegener's labeled Brushed Gold PVD circular coupon as a supplemental comparison, retaining Atomic PVD primary and Hidayath grain close-up; the 1000×1000 image loads in the actual Lab with source attribution and explicit non-WINC caveats. Fixed-condition screen comparison selected the mild warm digital F0 tint `#FFF2D6`; deeper tests were too mustard/dark. Micro-roughness sweep selected `0.15` for more visible fine linear variation; `0.25` appeared noisy. Kept Gold conductor F0 and owner HEX/R/A/Ring/Grv/Age unchanged. Focused recipe/reference tests 19/19 and ten-recipe Chromium flow passed with zero browser/shader errors; TypeScript, production build and diff checks are run for this checkpoint. The result is a closer digital appearance guide, not a factory match. Full evidence: Master Plan §25.196 and `/Users/a1234/.codex/visualizations/2026/12/08/winc-10-recipes-curved-effects/public-reference-comparisons/WINC-SHINY-LIGHT-GOLD-FRANZ-VIEGENER-1440x900.png`.

### 2026-12-11 — Antique Silver circular edge-patina mapping

Added a physical radial edge mask for the calibration disc front in the existing shared material compiler. The former planar bounding-box edge mask varied around a circular perimeter; the new radial mapping makes the edge treatment follow the disc outline. Plate/coupon stay planar, volume mapping limitations remain unchanged. No recipe/F0/owner values changed. Chromium/SwiftShader comparison confirmed the edge mask is visibly distinct from uniform patch oxidation, with zero browser/shader errors. Focused material tests 13/13, ten-recipe flow, reference/pagination scenario, TypeScript and production build pass. The current rim still looks softer/lighter than the third-party A&H image; no optical adjustment was justified. Full method and screenshot paths: Master Plan §25.197. M01 remains ACTIVE/PARTIAL; no WINC physical match is claimed.

### 2026-12-11 — Bright Nickel source candidate reviewed and rejected

Reviewed Peak Finish's directly hosted 1024×768 Bright Nickel-plated machined-part image and its process description. The nickel plating is visibly high-luster, but the dark backdrop, warm reflections and non-swatch geometry make the photo unsuitable for Bright Nickel hue/lightness tuning. Retained the existing Fiona McDonald plate and Lamberts nickel-plated plaque references; no recipe, material or source-priority changes. Detailed rationale: Master Plan §25.198. M01 remains ACTIVE/PARTIAL.

### 2026-12-11 — Bright Nickel and Brushed Nickel light-response sweep

Ran the existing Chromium/SwiftShader light-direction sweep for Bright Nickel and Brushed Nickel on identical 30 mm discs and spheres, using the common Balanced, Direction and Inspection lighting at 350 intensity. Balanced mean object luma was Bright Nickel 157.6 (disc)/192.8 (sphere) and Brushed Nickel 237.0 (disc)/180.1 (sphere): the relative brightness reverses with geometry. Across all directional/inspection azimuths, near-black fractions remained 0%; Bright Nickel disc varied much more with light direction than Brushed Nickel. No recipe/F0, common lighting or exposure changed. Browser/shader errors 0; mobile width 390/390. Full metric definitions and limits: Master Plan §25.199. M01 remains ACTIVE/PARTIAL.

### 2026-12-11 — Antique Silver oxide-colour sensitivity sweep

With the A&H 400×400 disc image and same 30 mm radial-mapped Lab preview fixed, tested oxide colours `#323231`, `#242424` and `#161616`. Even the darkest candidate changed whole-preview mean object luma by less than 1 and maximum channel values by only 3; near-black object pixels remained 0%. Kept the recipe-generated oxide colour because this does not materially close the visible gap and would risk fitting uncontrolled image lighting. Three screenshot captures and method are in Master Plan §25.200. No persisted recipe or renderer change; browser/shader errors 0. M01 remains ACTIVE/PARTIAL.

### 2026-12-11 — Antique Brass oxidation mode comparison and Advanced control

Under identical 30 mm disc, camera, neutral studio, exposure and recipe inputs, continuous `linearBlend` reduced the visible coverage-island contrast versus `softCoverage` (object mean luma 154.91→163.86; standard deviation 25.68→19.25). Kept the existing image-guided Antique Brass default at `linearBlend` and exposed the renderer-bound mode switch in Advanced controls for direct comparison. Focused tests 13/13, ten-recipe Chromium flow, TypeScript and production build pass; zero browser/shader errors. The source photo remains a third-party visual comparator and Antique Brass remains partial. See Master Plan §25.201.

### 2026-12-11 — Antique Brass Tone sweep after continuous oxidation

Swept digital Tone −0.40 to −1.00 under fixed `linearBlend`, 30 mm disc, camera, neutral studio and 0.92 exposure; loaded the 1408×774 source image in Chromium. A fixed interior plaque crop had median `[145,134,96]`. Against the same fixed disc-face crop, `softCoverage`/−0.40 had median-channel MAE 35; `linearBlend`/−0.40 had 35.67; `linearBlend`/−0.85 and −0.90 both had 7. Updated only Antique Brass's image-guided digital Tone start to −0.85 because it ties the lowest error while reducing blue-channel overcorrection versus −0.90; original F0/HEX/WINC values remain intact. This is screen-space tuning against a third-party image, not physical match. Evidence and caveats are in Master Plan §25.202. M01 remains ACTIVE/PARTIAL.

### 2026-12-11 — Antique Brass tint candidates rejected after sphere check

At Tone −0.85/continuous oxidation, tested five cool F0 tints on disc and sphere with the online 1408×774 target loaded and per-geometry preview conditions fixed. `#F8FAFF` reduced the disc crop MAE from 7 to 5, but darkened the sphere and could not raise the deficient blue component beyond raw F0; stronger tint candidates were worse. Kept neutral `#FFFFFF`, F0 and other owner values unchanged. Table/captures: Master Plan §25.203. Browser/shader errors 0; M01 remains ACTIVE/PARTIAL.

### 2026-12-11 — Antique Copper digital Tone refinement

With the 1408×774 Valley City target loaded and all inputs fixed except Tone, measured the same disc-face ROI across a bounded sweep. Target crop median was `[178,135,110]`; disc MAE improved from 24.33 at Tone −1.00 to 4.67 at −0.75, then rose to 6.00 at −0.70. Updated only Antique Copper's digital Tone start to −0.75; original F0 and WINC values remain intact. Actual reference load, ten-recipe Chromium flow, 13 focused tests and disc/sphere captures pass; sphere highlight and process/geometry differences remain disclosed. See Master Plan §25.204.

### 2026-12-11 — Brushed Nickel sample-disc reference and image visibility

Added Meir's real 776×1024 PVD Brushed Nickel sample-disc image as a selectable, fully attributed third-party comparison while preserving the existing Cisal primary and Future Glass alternate. Chromium showed the new image overflowing its 252 px frame and the containing fixed-height row; the Lab now fits the image and expands the reference card/grid. The owner's warm wood-floor handle photo remains contextual evidence only, unsuitable for finish color calibration. Reference/WINC unit tests 21/21, ten-recipe Chromium flow, TypeScript and production build pass; mobile width 390 px and browser/shader errors 0. Meir's grain is subtle and its finish process differs from WINC; no physical factory match is claimed. Full evidence and limitations: Master Plan §25.205.

### 2026-12-11 — Live audit of all ten finish images and Pearl Nickel primary correction

Loaded all ten current curated source images in Chromium without placeholder responses; all decoded at their native dimensions, fit completely in their reference cards at 1440×900, and generated zero browser/shader errors. Screenshot set and contact sheet are in `/Users/a1234/.codex/visualizations/2026/12/08/winc-10-recipes-curved-effects/public-reference-comparisons/`. Promoted Croft 6410's isolated Pearl Nickel image to primary after live comparison with the former British Ironmongery group image on warm wood; retained British Ironmongery as a contextual alternate and Forme N16 as a separate alternate. The Croft manufacturer describes matte nickel on brass with a yellow-pearl hint; its supplier product and image remain non-WINC. Unit tests 21/21; ten-recipe browser flow passes with all three Pearl images decoded, card clipping checks, baseline/custom identity, mobile 390 px and zero browser/shader errors. TypeScript and production build pass; no material values changed. See Master Plan §25.206.

### 2026-12-11 — Brushed Nickel tint rejected for cross-geometry inconsistency

At fixed neutral studio, exposure 0.92 and camera, tested the baseline and two digital reflectance tints on both the disc and sphere against the actual Meir sample-disc image. The tint `#808080` moved the disc median closer but drove the sphere median to `[60,55,47]`; `#727780` made the sphere `[57,58,58]`. Kept the recipe tint, F0, owner inputs and lighting unchanged. Cross-geometry capture: `/Users/a1234/.codex/visualizations/2026/12/08/winc-10-recipes-curved-effects/public-reference-comparisons/WINC-BRUSHED-NICKEL-REFLECTANCE-TINT-CROSS-GEOMETRY.png`. This is evidence for rejecting a disc-only fit, not a factory match. Full method and limitations: Master Plan §25.207.

### 2026-12-11 — Brushed Nickel Ring direction and live product pagination rechecked

An unchanged Brushed Nickel recipe was rendered at nine Ring directions with identical disc, camera, Balanced environment and 0.92 exposure. The current 180° direction yields a bright, comparatively flat normal-distance appearance; directions change both surface-grain contrast and anisotropic highlight intensity. The 0°/180° pair is equivalent as expected for an unoriented axis. Kept owner inputs and shared lighting unchanged; the photos do not provide a calibrated brush/light coordinate frame. Nine diagnostic captures and exact metrics: Master Plan §25.208. Re-ran the public catalogue Chromium pagination script against the configured local app/Supabase read path: 60 products across `[24,24,12]`, 60 unique product paths, no duplicates, Next disabled at the end and 0 browser errors. Focused WINC/reference tests 21/21, TypeScript, production build and `git diff --check` pass; build retains existing Browserslist, Tailwind and bundle-size warnings. This is online digital appearance comparison only; no WINC factory match is claimed.

### 2026-12-11 — Brushed Nickel microtexture reduced against Cisal reference

Loaded Cisal's actual 600×600 swatch and isolated groove depth, micro-roughness and anisotropy under a fixed 30 mm disc, default camera, 0.92 exposure and common light settings. The scratch-like streaks under directional inspection were driven by roughness microtexture, not groove depth: setting groove depth to zero barely changed gradient energy, while disabling microtexture reduced it from 23.143 to 8.879. Chose a `microRoughness` digital start of 0.10: Inspection gradient energy falls 23.143→11.975 with mean luma 189.35→191.71; Balanced mean luma remains 236.90→237.05. On the sphere, mean luma changes by <0.7 for the same recipe. Changed only the Brushed Nickel digital start and its unit/browser expectations. Focused suite 21/21, ten-finish Chromium, TypeScript, production build and `git diff --check` pass; known build warnings remain. Exact evidence and the no-factory-match limitation are in Master Plan §25.209.

### 2026-12-11 — Bright Nickel digital Tone plateau confirmed

Swept Tone 0.40–1.00 on the disc and sphere with the live Fiona McDonald primary loaded and fixed camera, Balanced lighting, 0.92 exposure, F0 and roughness. At Tone ≥0.70 the renderer output plateaus near mean RGB `[162,162,162]` on the disc and `[196,196,196]` on the sphere, while sphere near-white area grows to 37.38%. Kept the current +0.55 start; do not max Tone to conceal the remaining brightness gap or lose the reference's warm nuance. Ten actual Three.js renders had zero browser/shader errors. Measurements, captures and source limitations: Master Plan §25.210. No WINC recipe or renderer code changed.

### 2026-12-11 — Pearl Nickel warm-neutral reference correction

Compared current cool tint, neutral white, and bounded warm tints on a disc and sphere beside the live Croft 6410 image. Removing `#E6EFFF` restored the nickel family's warm silver appearance across both shapes without changing nickel F0. Stronger tints became too yellow. Tested pearl response 0–0.15 at four view yaws and thickness 100–1000 nm at low amount; visible interference became cool cyan/pink and the single retail view cannot calibrate angular response. Changed the digital tint to the neutral white fallback and retained pearl amount 0. Updated unit/E2E identity checks. 21/21 focused tests, ten-recipe Chromium, TypeScript, production build and diff check pass; browser/shader errors 0. See Master Plan §25.211. No factory physical match is claimed.

### 2026-12-11 — Antique Silver edge-mask candidates and owner handle image

Compared the existing radial patina profile with preview-only narrower edge starts at normalized radii 0.80/0.85/0.90 on the same 30 mm disc, recipe, view and A&H Brass online image. The narrower profile makes the center whiter but still cannot create the source component's multiple dark concentric relief bands. Kept the existing mapping; the difference is geometric and photographic, so a shader-wide darkening would overfit this one uncontrolled reference. The submitted two-handle photo is useful as a contextual example of satin/brushed versus brighter polished silver reflection, but the wood's warm bounce, mixed finish appearance and uncontrolled lighting make it unsuitable for colour/F0 calibration. No source, recipe, catalogue or database changed. Evidence and limitations: Master Plan §25.212. M01 remains ACTIVE/PARTIAL; no WINC factory sample match is claimed.

### 2026-12-11 — Ten-recipe and live public product pagination retest

Reran the live local public product list: 60 records over `[24,24,12]`, 60 unique paths, no duplicates, last-page Next disabled and zero browser errors. Reran the ten-recipe material review: all 10 recipes rendered disc and sphere views (20 cases) with visible geometry; Pearl Nickel responded at yaw −120°/0°/120°, and browser/shader errors were zero. These checks verify the current public list and renderer availability, not full finish matching or authenticated/brand-specific list behavior. No code, product rows or recipe values changed. Full evidence and remaining limitations are in Master Plan §25.213; M01 remains ACTIVE/PARTIAL.

### 2026-12-11 — Rose Gold radial brushing and seam-locked microtexture

Added a separate radial/sunburst brush path in the existing shared material engine for the Rose Gold online-disc reference; preserved concentric circular mode, CYC-0031 legacy behavior, owner R/A/Ring/Grv/Age values and shared lighting. Whole-period mapping requests 0.080 mm grooves and resolves 0.0799879 mm at the 14.5 mm calibration-disc edge; seam-locked polar microtexture resolves about 0.1186 mm there. Focused tests pass 22/22, TypeScript and production build pass, and Chromium loaded the 1805×1805 primary image with zero shader/browser errors, 12,950 changed pixels (>2 levels) between radial and concentric modes, working 8× macro/camera restoration and disclosed curved-surface fallback. Evidence files and the failed broader run limitation (external supplemental image decode timeout) are recorded in Master Plan §25.214. This remains a partial digital appearance comparison, not a WINC factory sample match.

### 2026-12-11 — Brand library pagination UI fixture

Added `scripts/e2e-local/calibrate/brand-library-pagination-mocked.mjs` and verified the actual authenticated Designer Studio workspace UI using an isolated mock membership and a synthetic 45-product brand result. Requests use offsets `0–19`, `20–39`, `40–59`; rendered page counts are `20/20/5`, all records are unique, final Next is disabled, and there are 0 browser errors or backend writes. The page-3 screenshot and qualification boundary are in Master Plan §25.215. This does not verify live brand RLS or hosted data. Admin Products remains a separate unpaged CMS query and should be assessed as its own scale requirement.

### 2026-12-11 — Pearl Nickel official reference source

Changed Pearl Nickel's primary digital comparator from a reseller image to Croft's official 6410 Oval Cabinet Knob page and image; Croft identifies the pictured finish as Pearl Nickel and lists the 32/38 mm variants. Actual browser loaded the 1033×1033 official image in the Lab with `contain` fit and the third-party digital-target disclaimer. The reference unit test passes 15/15 and focused browser verification has 0 errors. No recipe, F0, thin-film parameter or lighting changed: one product image cannot establish angular pearl response or WINC physical matching. Evidence and scope: Master Plan §25.216.

### 2026-12-11 — Ten primary digital reference image audit

Chromium loaded all ten current primary online references (10/10) and recorded their native sizes, 600×600 through 2500×2500. Visual review found them legible for their stated qualitative uses, with scoped caveats: antique brass/copper images include three samples in one frame, antique silver's raised rim dominates the flat-disc comparison, Rose Gold's image is explicitly illustrative/non-contractual, and Pearl Nickel is one static product angle. The reviewed contact sheet and per-finish suitability/limitations are in Master Plan §25.217. No recipe values changed, and none of these online images is treated as a WINC physical sample or colorimetric standard.

### 2026-12-11 — Antique Copper macro detail source

Added an A&H Brass Antique Copper alternate after checking the actual full image: although its product page says samples are usually 50 mm discs, the image itself is a tight edge crop. The Lab now names and limits it to local patina/burnished contrast at macro scale; it is not represented as a full-disc or WINC match. The 879×879 image, source attribution and disclaimers passed the browser check; reference unit tests pass 16/16 with 0 browser errors. No WINC recipe inputs changed. Details: Master Plan §25.218.

### 2026-12-11 — Current ten-recipe and oxidation-effect retest

Re-ran the actual local Material & Finish Lab in Chromium/SwiftShader: all ten recipes rendered on the same 30 mm disc and sphere under one fixed inspection light/exposure/camera setup (20 views), Pearl Nickel changed with viewing angle, and browser/shader errors were zero. Antique Copper oxidation changed 104,067 sphere pixels, 82,245 disc/bevel pixels and 371,280 engineering-cylinder pixels when coverage moved from 0.44 to 0; macro grain also produced a measurable response. Captures and measurements: Master Plan §25.219 and `/Users/a1234/.codex/visualizations/2026/12/11/winc-recipes-current/`. The user's two-handle image is contextual only, unsuitable for colour/F0 calibration. These are digital renderer checks, not WINC physical-finish acceptance. M01 remains ACTIVE/PARTIAL.

### 2026-12-11 — Pearl Nickel recipe interpretation

Reviewed Croft's official 6410 specification alongside independent plating and supplier catalogue descriptions: these characterize Pearl Nickel as soft satin/matte pale nickel with reduced reflection, and do not support assuming visible iridescent colour shift from the finish name alone. The Lab now says this explicitly; thin-film response remains experimental and off by default, with owner R/A/Ring/Grv/Age and nickel F0 preserved. Sources and test status: Master Plan §25.220. These third-party sources remain digital appearance references, not WINC physical-finish evidence.

### 2026-12-11 — Matt Black microtexture scale verification

The actual Matt Black recipe changes 18,885 disc pixels at normal scale when digital grain is switched off; on a sphere, the subpixel texture is fully filtered at normal distance and becomes clearly visible at 8× macro (203,419 pixels changed, max channel delta 43). Added a repeatable browser check that locks this scale behavior and preserves the restrained normal-distance appearance. No recipe values changed. Evidence and limitation: Master Plan §25.221; M01 remains ACTIVE/PARTIAL.

### 2026-12-11 — Low-Age oxidation coverage fix

Fixed the `softCoverage` threshold so Age is mapped to a percentile of the seeded patina field. Before the correction, Gunmetal Age 0.05 produced no image change and Brushed Nickel Age 0.05 was nearly inactive. Afterward all five nonzero-Age recipes showed measurable oxide differences on disc and sphere under identical camera/light/exposure; continuous Antique Brass/Copper results remained unchanged. The browser test, per-finish pixel metrics, shared unit tests (39/39), TypeScript and production build are in Master Plan §25.222. Online references remain digital appearance evidence, not WINC factory samples. M01 remains ACTIVE/PARTIAL.

### 2026-12-11 — Admin Products loading and UI pagination

Admin Products now fetches the authorized catalogue in stable 500-row ranges until the final partial page and renders 50 filtered rows per UI page. A 1,105-row authenticated browser fixture verified three API ranges, 23 UI pages, final-page bounds, cross-page selection, and whole-list search; it made no product writes. First/last-page screenshots and full qualification limits are in Master Plan §25.223. This remains client-side filtering after bounded full-list loading; hosted Admin RLS and deployed catalogue behavior are not verified.

### 2026-12-11 — Low-Age patina cylinder-path qualification

Extended the fixed-condition Chromium oxidation comparison to all five nonzero-Age recipes on disc, sphere, and cylinder. The separate cylindrical compiler path now has direct evidence: all 15 comparisons changed more than 1,000 pixels with maximum channel delta above 5 and no shader/browser errors. Per-recipe cylinder metrics and all captures are in Master Plan §25.224. This proves parameter binding on calibration geometry only, not product-surface morphology or factory matching.

### 2026-12-11 — Oxide colour renderer-binding qualification

Changed only the diagnostic oxide colour to cyan for five nonzero-Age recipes covering both `softCoverage` and `linearBlend`, on disc, sphere, and cylinder. All 15 fixed-condition render pairs changed more than 1,000 pixels with maximum channel delta above 5; no browser or shader errors. Five diagnostic disc captures and exact per-geometry counts are in Master Plan §25.225. Cyan is a control-binding sentinel, not a finish recipe or visual target; no material values changed.

### 2026-12-11 — Patina spread scale-binding qualification

Gunmetal (`softCoverage`) and Antique Copper (`linearBlend`) were rendered at spread 0.1 and 0.9 on disc, sphere, and cylinder with other conditions fixed. All six pairs showed more than 17,000 changed pixels and no browser/shader errors. This confirms the exposed spread control changes procedural scale in both blend modes; it does not select a best value against uncontrolled photography. Details/captures: Master Plan §25.226.

### 2026-12-11 — Edge patina distribution qualification

Compared uniform and edge masks for Antique Silver and Antique Copper on the supported disc and cylinder paths. All four fixed-condition pairs changed more than 15,000 pixels, with no browser/shader errors. This confirms the mask is bound in both blend modes; the sphere/volume edge mask remains unsupported and disclosed. Full evidence: Master Plan §25.227.

### 2026-12-11 — Owner-defined online-image acceptance standard and Antique Brass reference

The owner defined selected online finish photos as the WINC visual finish-acceptance standard: approval against the selected image counts as appearance acceptance in the Lab. Preserve publisher attribution and never imply a third-party image is WINC-origin or a controlled physical/colorimetric measurement. Added Classic Brass's isolated 1000×1000 Antique Brass AB coupon as a selectable alternate beside the existing Valley City reference. Reference tests pass 17/17; the actual Material & Finish Lab browser flow loaded all ten primary references plus the new alternate, checked attribution and the acceptance label, and passed product paging/scale guard, recipe controls and 390 px mobile layout with no browser/shader errors. Details: Master Plan §25.228. Visual acceptance of the ten recipes remains open.

### 2026-12-11 — Antique Brass tone retuned to owner-selected online acceptance image

Using the actual Classic Brass image and shared Lab disc renderer under fixed conditions, compared six digital Tone candidates against a central 400×400 source crop. Tone `−0.80` produced median `[156,139,86]` and MAE `6.67` to target `[174,138,87]`, improving on the prior `−0.85` candidate (MAE `10.00`). Updated only the digital tone; WINC HEX, conductor F0, R/A/Ring/Grv/Age, patina mode, shader, exposure and lighting were preserved. Focused material/reference tests 40/40, tone-fit browser measurement, ten-recipe Chromium, TypeScript, production build and diff check pass; zero browser/shader errors. The fit measures broad screen-space tone only; the ten finish appearances remain under review. Master Plan §25.229.

### 2026-12-11 — Antique Copper owner acceptance reference and digital tint fit

The owner confirms that the selected online photo is the factory-finish appearance acceptance standard; approval is judged against that image, with its actual publisher credited. Added Metal Offcuts' 1024×980 isolated Antique Copper disc as a selectable Lab alternate beside the existing Valley City and A&H references. Under fixed disc/camera/neutral-studio/exposure conditions, a 26-pair tint/Tone sweep reduced the center-crop median-channel error from 59 (`#D0D8CC`, Tone `−0.75`) to 1.33 (`#9D948A`, Tone `−0.75`); conductor F0 and all owner-supplied R/A/Ring/Grv/Age values remain intact. Actual Lab loaded the image, source attribution and acceptance label with no browser/shader errors. Focused reference/recipe tests passed 24/24, the 10-recipe Chromium regression and full reference workspace passed, 502 paginated product fixtures had no duplicates/omissions, mobile overflow was zero, TypeScript and production build passed, and `git diff --check` passed. Build reports existing Browserslist, Tailwind ambiguity and large-chunk warnings. Screenshot: `/Users/a1234/.codex/visualizations/2026/12/11/winc-copper-reference-check/WINC-ANTIQUE-COPPER-Metal-Offcuts-whole-disc-1440x900.png`. This is a center-colour fit only; full surface/patina appearance remains under review. Master Plan §25.230 supersedes earlier language that treated online photos as comparison-only references.

### 2026-12-11 — Antique Copper mottled oxidation appearance refinement

The Metal Offcuts owner-designated acceptance image shows mottled aged copper. The prior linear oxidation blend looked too uniform beside it, so Antique Copper now starts with the existing shared `softCoverage` blend at digital Patina spread `0.50` (0.48 mm cell scale). WINC HEX, F0, R/A/Ring/Grv/Age, tone, tint, shared compiler, studio and camera remain unchanged. Actual Lab comparison under identical oblique camera, neutral studio and exposure selected the mottled setting over linear blend. The raw variance metric was rejected for tuning because uncontrolled source-photo lighting differs from the reflective Lab view. Reference/recipe tests passed 24/24, TypeScript and the ten-recipe Chromium flow passed, and spread changes were verified on disc, sphere and cylinder with zero browser/shader errors. Focused ESLint, production build and `git diff --check` passed; build retains existing Browserslist, Tailwind and chunk-size warnings. Comparison screenshots: `/Users/a1234/.codex/visualizations/2026/12/11/winc-copper-reference-check/WINC-ANTIQUE-COPPER-patina-linearBlend-0.3-oblique-1440x900.png` and `/Users/a1234/.codex/visualizations/2026/12/11/winc-copper-reference-check/WINC-ANTIQUE-COPPER-patina-softCoverage-0.5-oblique-1440x900.png`. Full results and remaining limitations: Master Plan §25.231. Copper remains under whole-surface visual review.

### 2026-12-11 — Brushed Nickel normal/macro groove visibility

At fixed 30 mm cylinder, balanced studio, camera, exposure and anisotropy 0.75, only groove depth changed (0.045 mm vs 0). Normal view changed 0 pixels; the 8× macro changed 195,679 pixels (max channel delta 16, mean absolute channel delta 1.089) and reveals axial lines. This supports keeping the supplied physical scale rather than exaggerating fine grooves. A micro-roughness 0.10/0.04/0.00 sweep did not justify a digital recipe change. Paired screenshots: `/Users/a1234/.codex/visualizations/2026/12/11/winc-brushed-nickel-check/`. Brushed Nickel still requires whole-appearance review against the owner-selected online image; no recipe/source change was made. Master Plan §25.232.

### 2026-12-11 — Brushed Nickel Meir appearance fit

Used the owner-selected Meir sample disc as the online appearance-acceptance target. Under fixed 30 mm disc / balanced neutral studio / exposure 0.92 / default camera conditions, the previous tint/Tone rendered center median `[253,246,235]` (MAE 38.67) against the image's `[206,206,206]`; digital tint `#A0A8B0` plus Tone `−0.40` rendered `[207,210,205]` (MAE 2.00). Changed Brushed Nickel's digital oxidation blend from patch coverage to the shared continuous blend because the target is clean and uniform; owner Age remains 0.05. Preserved WINC HEX, nickel F0 and all owner R/A/Ring/Grv/Age values. Fixed-condition groove test: 0.045 mm vs 0 groove depth changes 0 pixels at normal distance and 195,679 pixels at 8× macro (max delta 16), so the groove is not exaggerated. Regression evidence and full desktop comparison: `/Users/a1234/.codex/visualizations/2026/12/11/winc-brushed-nickel-check/`; details in Master Plan §25.233. Nickel still needs full appearance acceptance, especially directional/specular response.

### 2026-12-11 — Directional inspection reflection floor for curved metals

The Nickel-specific ray sweep exposed that the old reduced inspection surround of 0.12 made up to 68.6% of its sphere near-black after the owner-image tint fit. Updated only the shared Lab `DIRECTIONAL_INSPECTION_STUDIO` surround to 0.80; the reduced softbox key/fill/rim, adjustable directional light, exposure and neutral match studio are unchanged. Removed the “reduced studio” label and clarified the inspection purpose. Bright Nickel passed the eight-angle disc/sphere sweeps in both lighting modes (minimum mean luminance 116.6; maximum near-black fraction 0). All ten recipes rendered on disc/sphere in both modes with zero browser/shader errors; Brushed Nickel's inspection sphere now has mean luminance 82.4 and zero near-black pixels. The generic Studio+directional mode still has a dark opposite hemisphere on curved Nickel and remains distinct. Full report/screenshots: `/Users/a1234/.codex/visualizations/2026/12/11/winc-brushed-nickel-check/`; lighting tests pass. Master Plan §25.234.

### 2026-12-11 — Material & Finish Lab tuning is UI-owned

Removed hardcoded per-finish digital appearance override maps. All ten WINC recipes now retain owner-supplied starting values and shared renderer defaults; per-finish appearance adjustments are edited in the Lab and stored in a versioned, validated browser-local profile. The Lab restores the last selected finish on reload; Reset recipe removes that finish's profile and restores the owner starting recipe. Focused tests 44/44, TypeScript, ESLint, Chromium save/switch/reload/reset, production build and `git diff --check` pass. This establishes editable tuning mechanics only; individual online appearance acceptance remains open. Details: Master Plan §25.235.

### 2026-12-11 — Antique Silver reference and Antique Brass cloud explanation

Promoted A&H Brass's isolated Antique Silver disc image to the Lab's primary reference and retained P.E. Guerin's engraved medallion as a contextual alternate. The live Lab decoded the selected image at 400×400 with zero browser errors; focused reference tests pass 18/18. Updated the six-page ten-finish current-review PDF to show the new Silver target and inspected the rendered pages. PDF: `/Users/a1234/Downloads/WINC-Material-Finish-Lab-10-Finish-Current-Review.pdf`; SHA-256 `84da8105a90d7882bb4d42cc75b49842322c4a511e6ea669f7b6ef9252588f9c`. Diagnosed Antique Brass's visible cloud pattern as the shared deterministic soft-coverage oxidation field driven by the WINC Age starting value 0.65; no recipe parameter changed. Online image comparison remains a digital appearance benchmark, not a WINC sample claim. Details and limitations: Master Plan §25.236.

### 2026-12-11 — Owner-selected Antique Brass image and edge patina

The owner selected A&H Brass's Brushed Antique Brass image (evenly brushed face, darker oxidized edge) as the Antique Brass digital appearance target. Made it the Lab primary; Classic Brass and Valley City remain attributed supplemental context. A fixed-condition Lab sweep isolated why the current Age 0.65 patch field looked cloudy. The owner-selected alternative `Edge and patch field` moved the digital oxidation toward a dark rim while retaining Age 0.65; selected it through Advanced Lab controls and verified it survives page reload in this browser's local recipe profile. No WINC starter value, factory identity, shader or global lighting changed. A&H image decoded 400×400; browser/shader errors 0; reference tests 19/19; `git diff --check` passes. Screenshots and sweeps: `/Users/a1234/.codex/visualizations/2026/12/11/winc-antique-brass-oxidation-sweep/`. Details and limits: Master Plan §25.237. This is still a third-party digital appearance comparison; Antique Brass and the other nine finishes remain under visual acceptance.

### 2026-12-11 — Antique Silver candidate profile and macro inspection

In the actual Material & Finish Lab, set Antique Silver's candidate to `Edge and patch field`, `Continuous blend`, Tone `−0.50`, roughness `0.30`; left the WINC HEX/F0/R/A/Ring/Grv/Age values, lighting, geometry and shader unchanged. Reload confirmed these settings persist in this browser-local profile. At normal scale the disc is neutral and even with visible edge shading, while linear brushing is subtle. At 8× the mapped grooves are prominent. The A&H image shows a shaped multi-ring sample, unlike the flat calibration disc, so those relief rings cannot be matched by tuning a material recipe. Master Plan §25.238 records the candidate and limitations; Antique Silver remains under visual review, not marked accepted.

### 2026-12-11 — Pearl Nickel thin-film control sanity check

Loaded the owner-selected Croft 6410 Pearl Nickel online target in the actual Lab. Under the same neutral studio, exposure, disc and camera, Pearl response `0.37` caused a conspicuous pink/violet rim; `0.13` was subtler, while baseline `0` remained closer to the target's pale satin impression. Undid both trial values and reloaded to verify Pearl response returned to `0`. No parameter tuning was kept. This confirms the experimental control is visibly connected to the shared renderer, but its current strong spectral rim is unsupported by the single static supplier image; keep the default off pending angle-controlled reference evidence. Master Plan §25.239.

### 2026-12-11 — Bright Nickel Lab-owned lightness candidate

In the actual Lab, loaded Fiona McDonald's Bright Nickel target and compared the same disc, neutral studio, camera and 0.92 exposure. Tone `0` rendered visibly darker than the pale warm-metal sample; changing only Lab Tone to `+0.55` visibly lifted the disc while preserving its warm-neutral cast. It remains darker than the photograph, so this is a partial digital candidate. Reload confirmed `+0.55` persisted in the browser-local profile. F0, chart HEX and supplied R/A/Ring/Grv/Age remained unchanged. Master Plan §25.240.

### 2026-12-11 — Shiny Light Gold Lab tone and texture candidate

Loaded the owner-selected Atomic PVD #4 Gold image in the actual Lab. On the same 30 mm disc, camera, neutral studio and exposure, Tone `−0.35` was retained as a Lab-only candidate after bounded `−0.20/−0.50` review; the Tone change affected 49,904 canvas pixels (max channel delta 41). Preserved conductor F0, chart HEX and owner R/A/Ring/Grv/Age. Grain strengths/sizes generated dense diagonal microtexture at 8× and larger sizes did not make normal-scale brushing resemble the image; high anisotropy `0.25–0.60` made the disc pale cream, so both were rejected and restored to the owner starting anisotropy and zero grain. Actual UI-driven browser verification loaded the 1456×1138 reference, reloaded the Lab, confirmed Tone `−0.35` persisted, and reported zero browser/shader errors. Evidence: `/Users/a1234/.codex/visualizations/2026/12/11/winc-gold-tone-check/`. Gold remains partial because its linear brushing is too subtle at normal scale. The refreshed three-page status and candidate report was rendered and inspected at `/Users/a1234/Downloads/WINC-Material-Finish-Lab-Latest-Review.pdf` (SHA-256 `7d5fabf2b517dd78c70cc66519e97d256e672a73d206483761270112c03d194d`). Master Plan §25.241.

### 2026-12-11 — Antique Brass edge-patina parameter comparison

In the actual Lab, compared Antique Brass Age values `0.20`, `0.40`, `0.55`, `0.65`; Patina spread `0.00` (`0.08 mm`) and `0.80` (`0.72 mm`); `Patch field` versus `Edge and patch field`; and `Patch coverage` versus `Continuous blend`. The existing edge-and-patch control removes the large cloudy face pattern but can make the rim too prominent. Finer spread creates fragmented noisy patches; coarser spread creates a nearly uniform rim. A Tone `−0.30` trial was not retained. Returned to Tone `0`, supplied Age `0.65`, spread `0.30` (`0.32 mm`), `Edge and patch field`, and `Patch coverage`; reload preserved the profile in the separate IAB browser. The face is still too smooth and brushing too subtle, so this is only a partial improvement. No source recipe, F0, factory identity, shader, light or catalogue record changed. No new screenshot was persisted; visual result was inspected live. Full findings and limits: Master Plan §25.242.

### 2026-12-11 — Antique Brass macro brushing and geometry check

On the same 30 mm disc, neutral studio, exposure `0.92` and owner-selected A&H image, the Lab's baseline Ring `90°`, pitch `0.08 mm`, depth `0.04 mm`, anisotropy `0.45` resolves fine regular grooves in 8× macro but leaves normal-scale brushing subtle. A `0.16 mm` groove-pitch trial was visibly too coarse in macro and was reverted. Inspection azimuths 0/90/180/270° caused only modest normal-view highlight changes. The A&H image contains raised concentric moulding absent from the flat disc; this geometry cannot be reproduced through material parameters. Returned the preview to neutral lighting and macro off. Actual UI state retained Tone 0, owner Age 0.65, edge patina/spread 0.30 and baseline pitch; browser error/warning logs were empty. No new screenshot was persisted and no source, shader or catalogue data changed. Antique Brass remains partial. Details: Master Plan §25.243.

### 2026-12-11 — Gunmetal Lab tone and oxidation candidate

Loaded the owner-selected PVD Technologies Gunmetal target in the Lab under the neutral studio, 30 mm disc and exposure 0.92. The source Tone 0 was nearly black; UI Tone +0.60 produced a more legible dark-charcoal appearance, consistent with the earlier numeric sweep (§25.194). Kept owner HEX/F0/R/A/Ring/Grv/Age unchanged. At Age 0.05, `Continuous blend` reduced the patchy face seen with `Patch coverage`; Grain strength 0.10 made macro stripes too regular/high-contrast and was reverted to 0. Reload verified Tone +0.60, continuous oxidation and owner Age persisted in the separate IAB browser profile. The screen had 0 browser errors and 2 React Router future warnings. No source recipe or shader was changed. Normal-distance brushing is still weak, so Gunmetal remains partial and is not included as complete in the PDF. Master Plan §25.244.

### 2026-12-11 — Matt Black near-complete digital candidate

Captured the Lab and shared-renderer preview at roughness `0.50`, `0.68`, and `0.80` against the Watermark Designs Matte Black target under the same 30 mm disc, neutral studio, exposure `0.92`, and camera. Roughness `0.50` gave a stronger edge highlight; `0.80` flattened the response. The owner value `0.68` is the closest of the three and remains unchanged. The canvas changed 52,728 pixels (max delta 39) between `0.50/0.68` and 47,604 pixels (max delta 17) between `0.68/0.80`; these are rendering-response metrics, not image-match scores. Captures are in `/Users/a1234/.codex/visualizations/2026/12/11/winc-matt-black-roughness-review/`. The one-page near-complete-only PDF is `/Users/a1234/Downloads/WINC-Material-Finish-Lab-Latest-Review.pdf` (SHA-256 `5af0fdaabb464532a19676621a4680a9c2691dc29e403be166fe022409daea7a`). No source recipe, material, or lighting changes; zero browser/shader errors. Matt Black is the sole near-complete digital candidate in the updated PDF, not a claim of physical WINC coating validation. Full evidence/limits: Master Plan §25.246.

### 2026-12-11 — Antique Brass cloud-free Lab candidate recheck

Rechecked the actual Lab against the selected Classic Brass AB digital appearance image. With the 30 mm disc, neutral studio, exposure `0.92`, and shared renderer fixed, the browser-local B candidate used tint `#FFFFFF`, Tone `−0.80`, Age `0.65`, `Edge and patch field`, `Patch coverage`, and spread `0.30` (`0.32 mm` effective field cell). The visible broad cloud patches disappeared and a darker edge remained; the face is still smoother and less brushed than the image, whose raised rim is geometry the flat disc cannot represent. Temporary F0-tint variations were reviewed, then returned to neutral `#FFFFFF`. No source recipe, shader, light, official finish identity, or catalogue data changed. Visual review was live only; no new screenshot file or final reload verification was retained. Antique Brass remains partial and excluded from the near-complete PDF. Details: Master Plan §25.247.

### 2026-12-11 — Bright Nickel reflection-spread candidate

Loaded the selected Fiona McDonald 2500×2500 reference in the actual Lab and held the 30 mm disc, Neutral studio, exposure `0.92`, camera, nickel F0, white tint and shared renderer fixed. Through Lab controls, compared Tone `+0.55/+0.75/+1.00` and roughness `0.12/0.20/0.25`. Tone values above `+0.70` added little disc brightness under this renderer; retained the previously measured `+0.55`. Roughness `0.20` broadened the reflection and lightened the flat disc compared with the owner start `0.12`; `0.25` looked brighter/flatter. Current browser-local candidate is Tone `+0.55`, roughness `0.20`; all WINC identities and F0 remain unchanged. No source or lighting edits. Live visual review only; no new screenshot or post-adjustment reload verification. Bright Nickel remains partial pending a controlled directional-reflection review. Master Plan §25.248.

### 2026-12-11 — Nickel profile persistence and Gunmetal anisotropy review

Reloading the Lab restored Bright Nickel's browser-local Tone `+0.55` and roughness `0.20`, with its F0 and WINC starting values unchanged. The single-view state persisted, but the reference image needed to be loaded again after reload. Under fixed exposure/camera/geometry, the Nickel disc stayed visible through 0°/90°/180°/270° Directional inspection; its rim highlight moved modestly. Neutral studio was restored afterward. For Gunmetal, anisotropy `0.20` and `0.30` made the disc too light versus the loaded dark PVD target; restored the owner start `0.15` with Tone `+0.60`, roughness `0.22`, Age `0.05` and the existing continuous oxide blend. Gunmetal's broad charcoal tone is plausible, but normal-view brushing remains weak. These were live UI checks without retained screenshots/pixel metrics; no source or factory record changes. Both finishes remain partial and outside the near-complete PDF. Master Plan §25.249.

### 2026-12-11 — Rose Gold radial Lab candidate

The local Lab's Rose Gold profile was compared with the owner-designated Ma Salle de Bain digital appearance target on the same 30 mm disc and neutral studio. Radial lines were selected through Lab controls; anisotropy `0.25` was retained as a tentative browser-local candidate after `0.10–0.50` comparisons (`0.50` was too strong). The owner groove depth `0.005 mm` remained nearly imperceptible at the radial center in 8× macro; a coarse `0.05 mm` diagnostic was rejected and reverted. Full reload retained radial mode, anisotropy `0.25`, the source-linked target, and unchanged owner HEX/F0/Ring/Grv/Age. Corrected the helper text to explain that radial mode is selectable and Ring is the linear direction. Focused material tests pass 10/10 and R5 mapping tests pass 7/7; TypeScript passes. Master Plan §25.245 records the evidence and the remaining smooth/broad-brush gap. No new screenshot was saved; Rose Gold remains partial and is excluded from completed-finish PDF claims.


### 2026-12-11 — Finish-scoped reference selection

Material & Finish Lab now loads the selected finish's curated primary reference on first visit and restores its previously selected alternate or local upload when switching back. Added browser regression assertions for Antique Brass Classic Brass alternate → Bright Nickel Fiona McDonald primary → Antique Brass alternate. The scenario uses deterministic 2×2 image responses for URL-selection checks; it verifies the initial Shiny Light Gold primary, the ten finish selections, Brass alternate → Nickel primary → Brass alternate, and Nickel local upload → Silver → Nickel upload restoration, plus saved-reference reload. It does not verify remote image quality. See Master Plan §25.250. This is an in-session UI improvement; recipes, official finish identities, renderer algorithms, and persistence schema are unchanged.


### 2026-12-11 — Antique Brass oxidation candidate remains partial

Reviewed the fixed-condition Lab captures beside the owner-selected A&H appearance image. Patch-only Age 0.20/0.40/0.65 leaves irregular clouds; edge masking removes those clouds but creates a broad rim. The Age 0.40 / Tone −0.80 candidate is smoother, yet too bright/yellow and lacks the target's brushed recessed face and raised dark grooves. No owner values or renderer changed. Keep it out of the near-complete PDF; next compare oxide colour and brushing/microtexture controls in the Lab without faking absent geometry. Evidence and exact paths: Master Plan §25.251.

### 2026-12-11 — Antique Brass oxide and texture sweep remains exploratory

Under the same 30 mm disc, neutral studio, camera and exposure `0.92`, a controlled local Lab capture reproduced the owner-start cloud pattern. Edge-and-patch oxidation reduced face clouds but made a broad rim; oxide tint and neutral/cool reflectance tint sweeps did not remove the yellow/olive mismatch; Tone `−0.80` was too dark/flat; low-level grain made the surface look striped. All changes were temporary in isolated Playwright browser contexts, not saved to the user's active browser profile. No application code, owner recipe, F0, factory identity or renderer changed. Evidence is under `/Users/a1234/.codex/visualizations/2026/12/12/winc-antique-brass-oxide-tuning/`. Antique Brass remains partial and excluded from the near-complete PDF. Full details: Master Plan §25.252.

### 2026-12-11 — Ten-finish review assignments and next controlled checks

Parallel read-only reviews reconciled existing evidence and next steps: Shiny Light Gold's latest browser-local candidate is Tone `−0.35`, white tint and owner roughness/anisotropy; next compare grain `0`/`0.03` at fixed `0.24 mm`. Bright Nickel's candidate is Tone `+0.55`, roughness `0.20`; retain the same Fiona image and compare it with owner roughness `0.12`, including one fixed directional light. Gunmetal's candidate is Tone `+0.60`, roughness `0.22`, anisotropy `0.15`, continuous low-age oxidation; next compare grain `0`/`0.03`. Rose Gold retains a tentative radial-brush anisotropy `0.25`; the owner groove depth is too small to resolve at the radial center. Antique Copper's candidate and Antique Silver's current oxidation profile require fresh identical-condition captures because retained review evidence conflicts with some previous narrative. Pearl Nickel's thin-film response `0.13`/`0.37` creates increasingly obvious coloured fringes; retain response `0` pending fixed-angle evaluation. Matt Black (`0.68`) is the sole near-complete digital appearance candidate in the existing PDF, pending fixed-condition disc/sphere confirmation. Each candidate is a Lab profile state, not a hardcoded recipe; references are owner-selected online appearance targets. See Master Plan §25.245–§25.252 and each prior checkpoint for source screenshots and limits.

### 2026-12-11 — Revalidated Lab and 502-row product paging fixture

Reran `scripts/e2e-local/calibrate/calibration-reference-workspace.mjs` on the current worktree. Ten finishes, Lab controls, HEX/RGB/Pantone-subset validation, colour swatch sync, reference flows, A/B view, material response diagnostics, scale guard, and mobile width passed with zero browser errors. Product paging returned 502 unique mocked rows over offsets `0/250/500`, with no duplicate or missing IDs; unconfirmed scale was blocked and the confirmed 20 mm OBJ fixture rendered. Three targeted unit files passed 30/30. Reference image requests in this run used 2×2 deterministic PNG stubs; this verifies request and attribution workflows, not visual material similarity. The run does not verify production catalogue counts or live API pagination. Full report: Master Plan §25.253.

### 2026-12-11 — Controlled Gold, Pearl, Black and Brass checks

In an isolated Lab profile, Gold grain `0` vs `0.03` was compared under identical image, disc, studio, camera and exposure; the low grain value was barely visible at normal framing. Pearl Nickel owner settings were captured at six yaw angles; highlight appearance changes with orbit while Pearl response stays off. Matt Black owner roughness `0.68` was captured on both disc and sphere. Antique Brass radial brushing at anisotropy `0.45` creates an unsuitable starburst; retain linear mode. All browser/shader errors were zero. These checks were isolated and do not modify the user's local recipe profile. Silver/Copper/Rose clean visual captures remain outstanding; an obscured attempt was deleted. Details and screenshot paths: Master Plan §25.254.

### 2026-12-11 — Live public product pagination recheck

`node scripts/e2e-local/calibrate/live-public-product-pagination.mjs` against the configured local Vite/Supabase read path returned 60 public products over `[24,24,12]`, 60 unique detail paths, zero duplicates, disabled Next on the last page, and zero browser page errors. Read-only only; no catalogue fields or rows were written. This is current public-catalogue evidence; authenticated Admin and brand-scoped views are separate. Master Plan §25.255.

### 2026-12-11 — Clean metal baselines and rejected Antique Brass anisotropy tweak

Captured clean owner-start Lab workspaces and preview crops for Antique Copper, Rose Gold and Antique Silver with consent preinitialized. Their online references loaded and the shared 30 mm disc/studio/camera/exposure conditions matched; the fresh isolated profile was empty, so only owner-start appearance was shown. A controlled Antique Brass linear anisotropy `0.45` vs `0.40` trial changed 52,755/191,420 pixels (maximum channel delta 18, mean max-channel delta 2.27), but the difference was too subtle to retain. Restored owner `0.45`. No source/preset or persistent user profile changed. Details: Master Plan §25.256.

### 2026-12-11 — Corrected Copper patina sweep harness

Fixed `winc-antique-copper-patina-fit.mjs`: it had reported tint/Tone values without applying them in a fresh isolated browser. The updated run sets tint `#9D948A` and Tone `−0.75` through Lab controls and asserts these values in the renderer recipe before comparing oxidation mode/spread. Captures now show the actual intended color state. `softCoverage` retains slightly more low-frequency mottling than `linearBlend`; crop metrics are diagnostic only and cannot select finish match. Supersedes the candidate-specific claims in the earlier §25.231 sweep. No app material/preset code changed. Details: Master Plan §25.257.

### 2026-12-11 — Nickel and Gunmetal bounded response checks

Bright Nickel roughness `0.12` vs `0.20` at Tone `+0.55` showed a modest broader/softer reflection at `0.20`, still flatter/grayer than its reference. Gunmetal grain `0` vs `0.03` produced only a subtle lit-region change and did not improve target-like brushed texture. Neither comparison changes owner starting recipes or establishes a completed finish. Screenshots: `/Users/a1234/.codex/visualizations/2026/12/11/wincyc-metal-pairs-JSs9Nk/`; details and conditions Master Plan §25.258.

### 2026-12-11 — Rose Gold radial brush candidate rejected at 0.25

Compared the owner linear-brush state (`A=0.10`) with radial mode (`A=0.25`) under identical preview/reference conditions. The radial direction better indicates center-origin brushing, but creates broad four-sector highlights unlike the reference's fine even grain. Do not retain 0.25; test a more restrained radial anisotropy. Screenshots: `/Users/a1234/.codex/visualizations/2026/12/11/winc-rose-gold-radial-ab-20261211-r01/`. Master Plan §25.259.

### 2026-12-11 — Antique Silver candidate A/B comparison

Compared Silver owner recipe in A with the existing Lab candidate in B (Tone `−0.50`, roughness `0.30`, edge-and-patch, continuous blend), without changing F0 or owner identity. B removes face clouds and gives a more even silver surface with edge shading, but still lacks the reference's visible brushing and concentric relief. A/B frame equality and browser/shader errors passed; 57.2% of canvas pixels changed. Full evidence and limitations: Master Plan §25.260.

### 2026-12-11 — Shiny Light Gold Macro grain check

Grain `0` vs `0.03` at 0.12 mm had negligible normal-scale difference; 8× macro showed dense diagonal bands even at zero grain. No increase retained. Macro exit restored the previous camera pose exactly (35°/24°). Browser/shader errors 0; evidence: `/Users/a1234/.codex/visualizations/2026/12/11/wincyc-gold-macro-Q7hlWc/`. Details: Master Plan §25.261.

### 2026-12-11 — Brushed Nickel current image-fit rerun

Meir's selected online sample crop median `[206,206,206]`; baseline tint/Tone rendered `[253,246,235]` (MAE 38.67), and Lab tint `#A0A8B0`/Tone `−0.40` rendered `[209,213,208]` (MAE 4.00) with owner F0/R/A/Ring/Grv/Age fixed. The preview remains cloudier and smoother than the swatch; next compare oxidation blend modes without changing owner Age. Candidate is isolated, not a source-map override. Details and evidence: Master Plan §25.262.

### 2026-12-11 — Brushed Nickel oxidation distribution A/B

At the same Meir reference and fixed recipe/camera/studio, compared Patch coverage with Continuous blend while retaining owner Age `0.05`. Continuous blend removes diffuse clouds visible with Patch coverage and makes the face more even. No profile or owner recipe was changed; the result remains a partial digital comparison. Evidence and caveats: Master Plan §25.263.

### 2026-12-11 — Rose Gold fine radial and groove-depth sweep

Lab-only Rose Gold radial anisotropy `0.05–0.15` left the first three values nearly smooth at normal distance and made `0.15` a broad sector/starburst. At anisotropy `0.08`, physical groove-depth sweep `0.005–0.020 mm` remained insufficient at normal scale. No exaggerated candidate retained. Details and screenshots: Master Plan §25.264.

### 2026-12-11 — Antique Brass oxidation distribution review

Fixed owner Age/F0 and preview conditions; compared spreads and uniform/edge masks with Patch coverage versus Continuous blend. Edge+Continuous best reduced the broad cloud field without creating a broad rim, but remained too smooth and lacked raised concentric details. Exploratory only. Screenshots and measurements: Master Plan §25.265.

### 2026-12-11 — Shiny Light Gold anisotropy sweep

With source identity/F0 fixed and Atomic PVD image loaded, linear anisotropy `0.10/0.15/0.20` did not reveal adequate normal-scale brushing; no change from owner start. Evidence and limits: Master Plan §25.266.

### 2026-12-11 — Pearl Nickel film response check

The Lab's pearl amount and thickness controls visibly alter edge color/response, but the tested values create cool/pink-cyan fringes unlike the selected pale warm satin digital target. Keep pearl response at owner start `0`; no candidate saved. Evidence and limits: Master Plan §25.267.

### 2026-12-11 — Ten online reference image load and clarity audit

All 10 curated owner-selected primary images decoded successfully in the current Lab catalogue. Visual contact-sheet review confirms a usable broad appearance subject in each; the 400×400 Brass/Silver crops, multi-piece Copper image and Pearl product photo limit fine-detail or geometry-matched comparison. Preserve sources and use them as the owner's digital appearance standards while documenting those limits. Contact sheet and exact dimensions: Master Plan §25.268.

### 2026-12-11 — Antique Copper patina sweep

With Copper's documented Lab tint/Tone and all owner values/F0 fixed, compared patina modes, masks, and spread through the Lab. Uniform Continuous blend reduced mottling without a dark border; the edge mask created a visible border and spread-only changes did not solve the pattern. No candidate saved. Evidence and conditions: Master Plan §25.269.

### 2026-12-11 — Material & Finish Lab Antique Brass cloud controls

Added optional Lab-only controls for the physical edge-band width and patch contribution, retaining legacy behavior exactly when unset. The 30 mm disc default screenshot matched the pre-change baseline pixel-for-pixel. A narrow `.75 mm` band and `.05` patch contribution reduce the broad cloud pattern but leave a pale, smooth face; bounded tone, F0-tint and grain sweeps did not close the online-image appearance gap. No finish profile was promoted. Targeted unit tests passed 14/14, TypeScript and production build passed, and `git diff --check` passed. Build warnings remain for stale Browserslist data, ambiguous Tailwind arbitrary classes and large chunks. Full evidence and constraints: Master Plan §25.278.

### 2026-12-11 — Brushed Nickel finish candidate rejected after controlled recheck

On the fixed 30 mm disc, the Lab F0 tint/Tone candidate closely matched the selected Meir coupon's center gray but introduced visible oxidation patches; setting oxidation to zero removed the patches and left an unnaturally smooth, unbrushed face. Coarser groove pitches produced ripple/concentric artifacts. No settings were saved; owner pitch and material values remain unchanged. Brushed Nickel stays partial. Conditions and images: Master Plan §25.279.

### 2026-12-11 — Brushed Nickel microtexture Lab candidate

With the Meir digital target loaded under fixed neutral studio, tested renderer-bound Lab micro-roughness at `0/.03/.05/.08`. `.05` gave visible, restrained directional grain at normal view; `.08–.10` was more pronounced and higher values became noisy. A separate isolated profile flow verified save, reload restore and Reset to owner defaults; the owner's actual browser and source recipe were not changed. Candidate evidence: Master Plan §25.280. Status remains pending full owner visual acceptance.

### 2026-12-11 — Gold and Gunmetal Lab micro-roughness candidates

Fixed-condition isolated Lab sweeps show renderer-bound micro-roughness creates visible fine brushed character at Gold `.04` and Gunmetal `.05`, without changing F0 or owner starting values. The effects appear directionally closer to the respective online targets but remain exploratory, with lighting, geometry and source-photo differences limiting exact comparison. No profile/source presets were promoted. Evidence and numeric render deltas: Master Plan §§25.281–25.282.

### 2026-12-11 — Bright Nickel and Pearl Nickel microtexture/film checks

Bright Nickel micro-roughness `.03/.05` added texture but did not improve the owner-selected smooth reflective plaque comparison; no setting promoted. Pearl response `.13` over unchanged `500 nm` film was checked at six camera angles and provided only a faint edge tint, with no distinct pearl appearance. Keep Pearl response at `0`. Both remain partial and unsaved; evidence is in Master Plan §§25.283–25.284.

### 2026-12-12 — Antique Silver, Brass and Copper Lab edge/texture checks

Antique Silver micro-roughness `.05` adds directional texture but cannot reproduce the online target's raised dark bands; a `.32 mm` concentric brush creates a rejected center starburst. Antique Brass edge-band widths `.25–1.5 mm` only trade pale face for a wider dark rim. Antique Copper's `.75 mm` edge width narrows its border but does not recreate broad irregular patina. No candidate was promoted or saved. Exact fixed conditions and evidence: Master Plan §§25.285–25.287.

### 2026-12-11 — Antique Silver candidate recheck

Fresh A/B recheck confirmed the Lab candidate (Tone `−0.50`, roughness `0.30`, edge-and-patch/continuous blend) looks closer in broad face tone than owner start, while still lacking the selected disc reference's brushing and relief. No profile saved; Antique Silver remains partial. Evidence: Master Plan §25.270.

### 2026-12-11 — Rose Gold brush-mode comparison

Compared Linear, Concentric circular, and Radial lines at the shared 30 mm view. Circular at owner A `0.10` reduces radial starburst but still lacks visible normal-scale ring brushing; stronger settings create broad sectors. No candidate retained. A deeper circular groove/macro run stopped with `ENOSPC` on screenshot write and is excluded. See Master Plan §25.271.

### 2026-12-11 — Rose Gold circular pitch/depth refinement

Repeated the groove test after disk space recovered. Groove depth is filtered completely at normal view for the owner `0.08 mm` pitch; 8× Macro shows the physical `.005 mm` grooves, and camera pose restores exactly. With depth `.005 mm`, circular pitch `.32 mm` is the first of `.08–.32` to show normal-scale rings. A restrained anisotropy `.12` at `.32 mm` makes them clearer; `.14–.16` creates broad sectors. The exploratory candidate profile survived reload and finish switching in an isolated test browser; Reset recipe returned owner values. It is not persisted in the user's active browser and is not accepted. Conditions/screenshots and numeric response: Master Plan §25.272.

### 2026-12-11 — Rose Gold directional inspection qualification

Swept the candidate through 8 inspection-light azimuths at fixed elevation/intensity, 30 mm disc, camera and exposure. No angle turned the face wholly black; rings and warm specular highlights were clearest near 180–225°. The 225° workspace image is the strongest current near-complete digital candidate, with the third-party reference beside it. Added Rose Gold as the second near-complete candidate in `/Users/a1234/Downloads/WINC-Material-Finish-Lab-Latest-Review.pdf`; owner visual review and persistence in the user's active browser remain pending. See Master Plan §25.273.

### 2026-12-11 — Antique Brass cloud-control candidate recheck

Rechecked the owner-start and edge/continuous patina settings in the actual Lab with A&H's selected 400×400 image loaded. The mask/blend change reached the shared renderer but left a bright yellow face, dark edge, and insufficient brushed detail. A bounded anisotropy sweep did not establish a good candidate. Verified Lab Reset restores owner mask, blend, Age, and roughness. No profile, official recipe, or source map was changed. Antique Brass remains partial. Evidence and conditions: Master Plan §25.274.

### 2026-12-11 — Parallel bounded A/B reviews: Gold, Nickel, Gunmetal, Pearl, Copper

Ran actual-Lab A/Bs for five finishes against their selected online appearance targets. Coarser Gold pitch remained too smooth; stronger Bright Nickel anisotropy broadened reflection but flattened the disc; Gunmetal Tone `+0.60` improved charcoal visibility but not its brushing; Pearl response/thickness produced no clear single-view improvement; Brushed Nickel radial mode produced a rejected starburst; warmer Copper oxide tint did not remove the cloud pattern. Images, recipe/frame assertions, conditions, and limits are recorded in Master Plan §§25.275–25.277. All remained partial; no profile/official recipe/source map was changed.

### 2026-12-12 — Lab oxidation detail control and Antique Brass morphology check

Added a shared Advanced `Oxidation detail` parameter, default `0`, to blend the existing broad periodic oxide field toward a deterministic fine field. It is bound through the common compiler for planar, radial, cylinder and product-local volume mappings; coverage thresholds follow the blended field. Old recipes and all ten WINC start values retain the broad-field output at the default. The control saves in the validated browser-local per-finish profile and Reset clears it. Actual Lab/browser checks confirmed visible rendering changes on disc, sphere and cylinder, profile save/reload/reset, and zero shader errors. Targeted tests pass 24/24, TypeScript, production build and the Lab workspace/product-pagination flow pass; mobile overflow is 0. Exact metrics, the rejected Antique Brass detail/seed/spread candidates, mocked 2×2 reference limitation and evidence paths are in Master Plan §25.288. The feature improves editing control but does not complete Antique Brass or constitute physical factory matching.

### 2026-12-12 — Antique Copper oxidation-detail Lab sweep

Loaded the selected Metal Offcuts whole-disc digital appearance reference (`1024×980`) and held the WINC owner recipe, 30 mm disc, neutral studio, exposure and camera fixed. Lab detail `.25–.50` distributes texture more broadly; `.75–1.0` is too mottled, while every setting remains too pale/pink versus the reference's dark brown. No candidate/profile retained. Evidence: Master Plan §25.289. Next Copper pass should independently explore editable tone and oxide-colour controls around a restrained detail value without changing conductor F0 or official inputs.

### 2026-12-12 — Refresh near-complete finish report

Rebuilt and visually inspected the two-page near-complete-only PDF using the current Matt Black and Rose Gold actual-Lab captures. Removed Brushed Nickel because its latest micro-roughness comparison did not improve the digital appearance match. The report records candidate settings, fixed conditions, and explicitly limits online images to digital comparison standards (not WINC physical samples or factory-match approval). PDF: `/Users/a1234/Downloads/WINC-Material-Finish-Lab-Latest-Review.pdf`, SHA-256 `61f7e9086c45c754d83c22b17216731932c87d09e24b1d94cb07711f783688e7`. Full checkpoint: Master Plan §25.290. M01 remains ACTIVE/PARTIAL; the other eight finishes remain in progress.

### 2026-12-12 — Antique Copper oxide colour and distribution review

Used the Metal Offcuts online appearance image as the owner's digital standard and compared oxide colours, spread and distribution through Lab controls in an isolated browser. Kept the owner conductor F0 and owner R/A/Ring/Grv/Age unchanged. The warmer oxide values only slightly affected mottling; the edge controls removed clouds by producing an overly smooth face/rim; fine uniform spread became stippled or retained synthetic patches. No candidate persisted or was accepted. Actual 1440×900 Lab captures are under `/Users/a1234/.codex/visualizations/2026/12/12/winc-antique-copper-oxide-lab-comparison/`; browser/shader errors `0`. Antique Copper stays partial. Full conditions and channel deltas: Master Plan §25.291.

### 2026-12-12 — Gold, Gunmetal and Antique Silver Lab follow-up

Shiny Light Gold's micro-roughness `.05` makes fine diagonal brushing subtly visible at normal scale and clearer in macro; it is a Lab-only candidate, still partial. Gunmetal microtexture `.05` adds fine speckling but does not match the reference's stronger diagonal brushing. Antique Silver oxidation detail `.5/1` adds clouding without matching linear grain or raised bands. All image references loaded in actual Lab contexts and browser/shader errors were zero; owner identities and starting recipe values were preserved and no user profile or source recipe was changed. Evidence paths and measurements: Master Plan §25.292. None of the new candidates is promoted to the near-complete PDF.

### 2026-12-12 — Brushed Nickel microtexture directional-light sweep

Compared Lab micro-roughness `0` versus `.05` at eight inspection-light azimuths with the owner Meir reference loaded and all other recipe, geometry, camera and exposure settings fixed. The `.05` grain remains subtle through the sweep and does not make the material broadly black; it is a Lab-only candidate for combined neutral-studio review, not a completed match. No profile or owner start value changed. Evidence and exact deltas: Master Plan §25.293. Product pagination verification is reused from §25.255 and the existing Admin fixture report.

### 2026-12-12 — Brushed Nickel combined neutral-studio candidate

Compared the existing Lab tint/Tone candidate with micro-roughness `0` and `.05` under fixed Neutral studio, exposure, camera and 30 mm disc. The center-color candidate measured MAE `4.00` against the Meir image before the microtexture change; `.05` adds visible normal-scale diagonal brushing (39,322 canvas channels changed above delta 2, max `8`, mean absolute delta `.3442`) while broad oxide shadows remain. No candidate/profile was accepted or saved. Full conditions and evidence: Master Plan §25.294. Brushed Nickel remains partial.

### 2026-12-12 — Antique Brass and Pearl Nickel bounded Lab follow-ups

Antique Brass grain-strength sweep `.05/.10/.20` adds visible fine grain at `.20` but leaves the large pale cloud oxidation dominant; no candidate retained. Pearl Nickel roughness `.42/.55/.68` weakly softens highlights at `.55`, while `.68` is too bright and flat; the Croft single view cannot establish a pearl match. Both checks used owner images as online digital appearance targets, isolated Lab browser profiles, fixed geometry/lighting/camera/exposure, and reported zero page/shader errors; neither saved a profile or changed owner inputs. Exact metrics and screenshot locations: Master Plan §§25.295–25.296. Both finishes remain partial.

### 2026-12-12 — Bright Nickel sphere roughness check

Compared roughness `.12` versus `.20` on a material sphere against the Fiona McDonald online appearance image, holding neutral studio, exposure, camera and owner values fixed. `.20` slightly brightens the sphere but blurs reflections; it does not close the gap to the flat plaque target. No candidate/profile retained; zero browser/shader errors. Exact metrics and captures: Master Plan §25.297. Bright Nickel remains partial.

### 2026-12-12 — Antique Copper Lab grain-strength sweep

Against the Metal Offcuts online target, held owner recipe and the 30 mm disc/neutral studio/camera/exposure fixed while sweeping grain strength `0/.05/.10/.20`. `.20` adds stippled texture but leaves a pink body hue and broad cloud oxidation; no candidate retained. No profile/source/owner values changed; zero browser/shader errors. Metrics and actual captures: Master Plan §25.299. Antique Copper remains partial.

### 2026-12-12 — Gunmetal brushing direction and Antique Silver edge band

Gunmetal Ring direction sweep `0/30/45/60/90°` confirms the owner `0°` direction best matches the online PVD image's diagonal brushing; other tested directions weaken or rotate the grain. Antique Silver edge width `.25–1.5 mm` changes rim shading but cannot add the reference's embossed dark grooves. No candidate/profile saved; both used fixed Lab conditions and reported zero browser/shader errors. Exact metrics and captures: Master Plan §§25.298 and 25.300. Both remain partial.


### 2026-12-12 — Shared Lab oxidation morphology control

Added adjustable, profile-persisted `patinaMorphology` without changing owner recipe defaults. Actual Lab A/B sweeps on the same Brass and Copper disc conditions confirmed the field affects the shared shader and surfaced no browser/shader errors. The irregular cellular pattern is still stylized and does not yet improve the selected online appearance targets enough to promote a profile. Focused tests 24/24, TypeScript, diff check and production build passed. Evidence and exact metrics: Master Plan §25.301. Brass and Copper remain partial; continue tuning morphology/patina character through the Lab controls only.


### 2026-12-12 — Ten-recipe Lab regression after oxidation morphology

Actual Chromium Lab flow passed for all ten: selectable in expected order, editable, profile-save succeeds, Reset returns each to owner Tone `0`, last selected finish survives reload, and browser errors are zero. This is functional regression evidence only; appearance acceptance remains per finish. Details: Master Plan §25.302.


### 2026-12-12 — Aged Brass/Copper morphology matrix and curved regression

An independent 24-frame actual-Lab sweep across patina spread and morphology found no natural-looking candidate for Brass/Copper; both remain partial and no profile was saved. The shared curved regression still passes on sphere, disc/bevel and cylindrical fixture: oxidation/grain changed measurable pixels with zero page/shader errors. Evidence and exact numbers are in Master Plan §§25.303–25.304.


### 2026-12-12 — Shiny Light Gold and Rose Gold follow-ups

Controlled micro-roughness comparisons against the selected Atomic PVD Gold and Ma Salle de Bain Rose Gold images produced visible grain but no unambiguous fit improvement; no profile was promoted. Owner values unchanged; zero browser/shader errors. Evidence and settings: Master Plan §§25.305–25.306. Both finishes remain partial.


### 2026-12-12 — Pearl Nickel cross-angle Lab check

Nine actual Lab views tested pearl response `.05/.10/.20` at three sphere angles; zero renderer/browser errors. Higher response creates measurable optical changes but visible color fringe/moire without better fit to the selected soft satin image. Kept owner value zero and saved no profile. Evidence: Master Plan §25.307. Pearl Nickel remains partial.


### 2026-12-12 — Antique Silver circular-brush pitch rejection

Actual Lab test of concentric pitches `.08/.75/1.50 mm` created spindle/ripple patterns unlike the selected image's raised circumferential bands. Rejected; owner values and profiles unchanged; zero shader/browser errors. Master Plan §25.308.


### 2026-12-12 — Gunmetal tentative Lab candidate

Tone `.55`, oxidation `0`, micro-roughness `.05` appears closer to the PVD online target, with target/rendered center medians `[61,59,62]` / `[60,60,60]`. Automated A/B locator did not execute, so candidate remains tentative and no profile was saved. Complete a valid paired comparison before promotion. Master Plan §25.309.


### 2026-12-12 — Bright and Brushed Nickel primary-reference checks

Bright Nickel anisotropy `.25` broadens/brightens the highlight but is only exploratory and may over-brighten. Brushed Nickel oxidation `.02/0` reduces clouds but neither matches the Cisal brushing clearly. Primary image source was asserted for both; obsolete mismatched captures were removed; no profiles or recipes changed; zero browser/shader errors. Master Plan §§25.310–25.311. Both remain partial.


### 2026-12-12 — Gunmetal paired comparison complete

Valid simultaneous A/B now compares owner baseline against Tone `.55`, oxidation `0`, micro-roughness `.05`; the verified `1920×1266` primary image is visible in the captured workspace. Same disc, camera, studio and exposure; both canvas frames synchronized. B appears closer in dark gray tone and diagonal brushing. Keep as an owner-review candidate only; no profile or source recipe was saved. Metrics/screenshots: Master Plan §25.312.

### 2026-12-12 — Rose Gold, Gold and Bright Nickel controlled comparisons

Rose Gold's actual-Lab A/B found the concentric-brush candidate improves radial pattern character but remains much paler than its selected Ma Salle image; tone/tint brackets did not close the color gap. Shiny Light Gold's Tone `−.35` + micro-roughness `.04` candidate adds closer diagonal grain but remains unaccepted. Bright Nickel's Tone/roughness/anisotropy candidate remains too cream-white against Fiona McDonald's plaque. No profile or owner recipe values were saved. Browser/shader errors were zero. Full conditions, metrics and screenshot paths are in Master Plan §§25.313–25.315.

### 2026-12-12 — Refresh near-complete-only Lab PDF

Reassessed current evidence across all ten recipes. Only Matt Black remains eligible for the concise near-complete digital candidate report; the other nine stay in the working plan and are excluded. The PDF uses the prior actual-Lab 1440×900 capture and explicitly identifies the comparator as an owner-selected online appearance image, not a WINC physical sample. Full decision and limitations: Master Plan §25.316.

Updated artifact: `/Users/a1234/Downloads/WINC-Material-Finish-Lab-Latest-Review.pdf` — 1 page, SHA-256 `34ae764f7a34835d1cb150df9bd2b2b722b60a1efbfcdd7475d4cd534651e774` (303,519 bytes). Rendered and visually checked after generation.

### 2026-12-12 — Bright Nickel Lab reflectance and optical-control sweep

A new isolated actual-Lab tint sweep confirmed all warm/gray F0-tint candidates darken the nickel further from the Fiona plate; neutral white is the brightest input. A controlled Tone/roughness/anisotropy matrix and Tone ceiling check found that the highest candidate brightness loses the target's warm silver hue, while lower-Tone/high-anisotropy candidates over-brighten to cream. No profile was saved, owner F0 and recipe remain untouched, and no candidate was promoted. Browser/shader errors: 0. This identifies a common reflection/material response gap rather than an appropriate per-finish tint correction. Exact measurements and evidence: Master Plan §§25.317–25.318. Continue with oxidation morphology, which has a separate owner-reported cloud-pattern issue.

### 2026-12-12 — Antique Brass fine-scale and edge-only oxidation follow-up

A nine-frame actual-Lab fine-scale sweep confirmed Spread down to `0` plus Detail `1` turns broad clouds into dense speckles/camouflage; no candidate was retained. A separate controlled edge-mode comparison removed the large cloud pattern at a narrow `0.5 mm` rim, but left a smooth bright-gold face unlike the selected A&H dark brushed surface with raised rings. No profile, owner inputs, source recipes or material algorithms changed; browser/shader errors were zero. The cloud issue can be avoided with current Lab controls, but Antique Brass does not yet match its selected online digital appearance target. Full conditions/measurements: Master Plan §§25.319–25.320.

### 2026-12-12 — Brushed Nickel combined candidate qualifies for near-complete review

A paired actual-Lab A/B combined tint/Tone/microtexture/continuous-oxidation preview improved the selected Meir online digital appearance comparison while preserving the owner baseline in View A and all F0/R/A/Ring/Grv/Age values in View B. Center sample median moved from `[253,246,235]` (MAE `38.67`) at owner start to `[207,210,206]` (MAE `1.67`) against target `[206,206,206]`; the candidate showed clear diagonal grain. It remains a digital candidate, with rim reflection and geometry differences outstanding; no profile was applied to the user's regular browser. Add to the near-complete-only PDF for owner review. Detailed methods and limitations: Master Plan §25.321.

### 2026-12-12 — Refresh near-complete candidate PDF

The current two-page report contains Matt Black and Brushed Nickel as near-complete **digital** candidates, each with the actual Lab workspace capture, candidate values and explicit online-reference/geometry limits. Eight finishes remain outside the report. Both pages were rendered and visually inspected. PDF SHA-256: `e4b5db2969aa0ae967c7c6cdb800c26ad90c4b8d910c3dde9803ff4646e278ec`; size 606,885 bytes. See Master Plan §25.322.

### 2026-12-11 — Gunmetal A/B candidate saved in the Material & Finish Lab

Compared the original Gunmetal recipe against a Lab-only candidate in the actual G1 renderer, using the selected PVD Technologies image, a fixed 30 mm circular disc, Neutral finish-match studio, exposure `.92`, default camera and identical A/B settings. Candidate: Tone `.55`, oxidation coverage `0`, micro-roughness variation `.05`; owner F0, roughness, anisotropy, Ring, Grv, Age and HEX were preserved. Central crop medians: target `[61,59,61]`, baseline `[27,27,27]` (MAE 33.33), candidate `[62,62,62]` (MAE 1.67). This metric covers broad center colour only; side/rim reflections remain different. The user Chrome Lab profile retained the values after reload and Reset restored the owner start. Screenshot/evidence folder: `/Users/a1234/.codex/visualizations/2026/12/11/winc-gunmetal-ab-r2/`. Gunmetal is a near-complete digital appearance candidate pending owner review, not a physical WINC sample match. The updated three-page near-complete-only PDF is recorded in Master Plan §25.324.


### 2026-12-12 — Antique Brass follow-up rejected

Lab-only circular/linear brushing and narrow edge-oxidation sweeps reduced the reported cloud artifact in some variants, but none matched the owner-selected A&H online image's dark brushed field and formed rim together. No profile or recipe was saved. Antique Brass remains partial. See Master Plan §25.326 and evidence at `/Users/a1234/.codex/visualizations/2026/12/11/winc-antique-brass-ring-brush/`.


### 2026-12-12 — Product pagination and ten-recipe functional regression

Live product pagination passed for 60 products across pages `24/24/12`, with 60 unique paths and zero browser errors. Material & Finish Lab selection/edit/profile save/reset/reload passed for all ten recipes with zero browser errors. These are functional checks only; nine finish appearance targets are not thereby accepted. See Master Plan §25.327.


### 2026-12-12 — Antique Copper partial Lab tuning

A controlled A/B tone/tint fit improved the centre crop from the owner start to MAE `3.33` against the selected Metal Offcuts online image. Patina spread/mode and oxide-colour sweeps altered the surface and patch warmth but did not yield a sufficiently convincing whole finish. No profile saved; Antique Copper remains partial. Full settings and screenshots: Master Plan §25.328 and `/Users/a1234/.codex/visualizations/2026/12/12/winc-antique-copper-fit-v3/`.


### 2026-12-12 — Antique Copper primary reference and patina scale explanation

Set the owner-designated Metal Offcuts whole-disc image as Antique Copper's primary Lab reference; retained Valley City and A&H images as supplementary comparisons. Added a generic wavelength estimate so the Patina spread control reports the actual broad/fine noise range behind visible cloud scale. Focused tests passed 29/29, TypeScript and build passed, browser fixture loaded the correct reference with zero errors. Candidate finish remains partial and no profile was saved. Details and screenshot: Master Plan §25.329.


### 2026-12-12 — Antique Copper oxidation morphology remains partial

Replaced the shared morphology field's regular cellular islands with a deterministic periodic warped multiscale noise field. The 20-frame actual-Lab detail/morphology sweep produced visible effects with zero browser/shader errors, but the result remains mottled and is not accepted against the selected online digital target. No Lab profile or owner recipe was saved. Focused tests passed 25/25, TypeScript passed, and `npm run build` passed (with existing Browserslist, utility ambiguity and large-chunk warnings). Contact sheet and measurements: Master Plan §25.330, `/Users/a1234/.codex/visualizations/2026/12/12/winc-copper-oxidation-detail-matrix/`.

### 2026-12-12 — Copper coverage and morphology follow-up

Swept 20 additional actual-Lab combinations across Copper oxide coverage `.05–.44` and morphology `0–.75`, with lighting, exposure, camera, F0/tint, Tone, spread and blend held fixed. Sparse oxide still appears as scattered gray patches; higher coverage restores broad mottling. No profile was saved. Independent fixed-condition Brass/Silver review confirmed the edge mask produces an artificial ring rather than the target formed-metal/oxide transition. Neither finish qualifies for the near-complete PDF. See Master Plan §25.331 and the Copper/Brass/Silver contact sheets; browser/shader errors were zero.

### 2026-12-12 — Brass oxide colour and Rose Gold/Pearl Nickel review

Brass's Oxide colour control was verified in the actual shader with nine fixed-condition colour/coverage candidates; oxide tint changes rendered pixels, but the broad cloud field remains unacceptable. Rose Gold radial brushing is bound but does not yet show the reference's fine radial texture without spoke highlights or aliasing. Pearl Nickel's nonzero optical-film response produces strong coloured bands not justified by its selected product-photo target; owner default remains unchanged. All three remain outside the near-complete PDF. See Master Plan §25.332 and the referenced evidence folders; no owner profile or starting recipe changed.

### 2026-12-12 — Bright Nickel reflection candidate bracket

Matched the earlier Tone-only result to its actual Roughness/Anisotropy conditions and ran a controlled 3×3 Lab grid at Tone `.35`. Roughness `.20` / Anisotropy `.20` brought the reference center median within channel MAE `4`, but the full reflected appearance remains different. Second-angle and macro review are recorded below; Bright Nickel remains outside the near-complete PDF. Evidence: Master Plan §25.333, `/Users/a1234/.codex/visualizations/2026/12/12/winc-bright-nickel-ra-grid/`; zero browser/shader errors.

The second-angle and macro review is now complete. At yaw 55°, the candidate remains brighter at the rim; macro 8× reveals fine linear texture. Entering/exiting macro at that yaw verified the exact yaw and camera zoom restore; browser/shader errors `0`. The center-color candidate is not yet a complete appearance match, so no profile or PDF page was added. Updated evidence: Master Plan §25.333.

### 2026-12-12 — Parallel finish/reference review checkpoint

Completed read-only parallel reviews of Gold/Bright Nickel, Brass/Copper, and Silver/Rose Gold/Pearl Nickel. All seven remain ACTIVE/PARTIAL: local colour metrics or visible control response alone do not qualify whole-image appearance. No owner recipe or saved profile changed. A new flat Antique Silver finish chip is supplementary only; retain the selected A&H flat-disc image for the current disc comparison, and use ornate silver knobs only as contextual geometry examples. Online references are digital appearance standards, not WINC physical specimens. Next: continue controlled Lab-only tests for Gold brushing, shared nickel reflection, Rose radial groove filtering, and Lab-controlled correlated oxidation morphology/edge transitions. Full findings and image paths: Master Plan §25.334.

### 2026-12-12 — Organic oxidation frequency control

Added an editable Lab frequency control for only the organic patina morphology field, with a compatibility default at `1×` and visibility gated on oxidation/morphology being active. The packed texture, shared material compiler, and per-finish validated local profile remain the common implementation. Focused tests `27/27`, TypeScript, and production build passed. Actual Copper disc comparison changed `34,627` pixels (max channel delta `76`) from `.5×` to `4×`, with no browser/shader errors; screenshot/script are documented in Master Plan §25.335. The effect is verified, but the image still reads as mottled rather than matching the selected online target; no candidate was saved.

Added Simple-level `Slightly darker` / `Slightly lighter` buttons that adjust the active finish by relative ±0.05 Tone increments; the current value remains visible and custom tinting / Advanced Tone remain available. The all-ten actual browser flow exercised both controls for every recipe, then verified the existing edit/save/reset/reload path; zero browser errors. Changes remain Lab-only, save per finish, and Reset returns to the owner start. Master Plan §25.335.

### 2026-12-12 — Lab-controlled oxidation boundary softness

Added `patinaBoundarySoftness` to the shared recipe and Advanced Oxidation controls for soft-coverage mode. The `0.1` default preserves the prior renderer threshold filter, and `fwidth` remains a lower bound for alias protection. Planar, radial, cylinder and product-volume compiler paths bind the control. Fixed-condition Antique Copper radial-disc browser sweep at `.01/.1/.5` changed 15,283 pixels between `.01` and `.1`, and 50,623 pixels between `.01` and `.5` (maximum channel delta 40); shader/page errors were zero. Review found sharp irregular islands at `.01` and nearly erased oxide at `.5`; the Copper remains too pink/light versus its selected Metal Offcuts online digital target. No profile or owner start values were saved. See Master Plan §25.336 and `/Users/a1234/.codex/visualizations/2026/12/12/winc-patina-boundary-softness/`.

Follow-up unsaved A/B used fixed Copper tone/tint and oxide colour/coverage with morphology `0.65`, pattern frequency `2×`, and boundary softness `.15/.22/.30`. The candidates were visibly brown but too uniform and matte beside the selected reference. View A remained unchanged; all were rejected without saving. Evidence: Master Plan §25.337 and `/Users/a1234/.codex/visualizations/2026/12/12/winc-antique-copper-softness-candidates/`.

Extended the shared organic morphology frequency control to `8×` and tested `4×/6×/8×` at fixed Copper conditions. `4×` vs `8×` changed 24,609 rendered pixels (maximum channel delta 12) with zero browser/shader errors; View A remained unchanged. The finer frequency adds some texture but the brown surface remains too uniform versus the selected image, so no candidate profile was saved. Tests `29/29`, TypeScript and build pass. Evidence and script: Master Plan §25.338 and `/Users/a1234/.codex/visualizations/2026/12/12/winc-antique-copper-frequency-extension/`.

Followed with a five-colour oxide tint bracket at fixed Copper colour/pattern/lighting. Oxide tint changed actual pixels (44,395 changed, max delta 28); central mean RGB ranged `[109,70,51]` to `[114,73,52]`, while luminance deviation stayed nearly constant (`17.61–17.91`). The variants remain too even and do not match the selected image's nuanced patina. No profile saved. This points the next investigation toward the shared pattern/BRDF response, not another oxide-colour control. Master Plan §25.339; evidence `/Users/a1234/.codex/visualizations/2026/12/12/winc-antique-copper-oxide-contrast/`.

Added the Lab-only `patinaMaterialBlend` control, separating oxidized area coverage from the material blend strength; `.5` is the compatibility default. A/B GPU sweep `.25/.5/.75/1` changed 42,972 pixels (max delta 34), with View A unchanged and no shader/page errors. High blend makes oxide more visible but also too gray/dark; a warm oxide tint bracket improves warmth without producing a passing Copper match. No profile saved. Focused tests `31/31`, TypeScript and build pass. Details/screenshots: Master Plan §25.340 and the `winc-antique-copper-material-blend` / `winc-antique-copper-material-bracket` evidence folders.

At warm oxide `#563321` and blend `.75`, a frequency `4×/6×` bracket changed 31,951 rendered pixels (max delta 15) but still did not yield reference-like reflected variation. Candidate comparison remains unaccepted; no profile saved. Evidence: `/Users/a1234/.codex/visualizations/2026/12/12/winc-antique-copper-wavelength-blend/` and Master Plan §25.340.

### 2026-12-12 — Lab-controlled conductor reflectance retention in oxidation

Added `patinaReflectanceRetention` to the shared recipe registry, Advanced oxidation group, mapping capability sets and shared shader compiler. Default `0` keeps existing recipe behavior; the control is only exposed for soft-coverage oxidation on metallic conductors with F0. Focused material/WINC tests passed `32/32`, TypeScript passed, and the production build passed with the existing Browserslist/Tailwind/chunk warnings. Chromium/SwiftShader compared Copper retention `0/.5/1` with fixed view conditions: `0` vs `1` changed 21,480 pixels (max channel delta 65), browser/shader errors were zero, and saved View A stayed unchanged. At `1`, oxide patches almost disappear; intermediate values look pink rather than like aged copper, so the control is a technically effective but simplified BRDF blend and is not accepted as a recipe improvement. No profile was saved. Evidence and script: Master Plan §25.341 and `/Users/a1234/.codex/visualizations/2026/12/12/winc-antique-copper-reflectance-retention/`.

Recommendation recorded for tone choice: Simple mode should present `Slightly lighter / Standard / Slightly darker`, derived from the active finish profile; hue/temperature tint remains separate, and a non-standard choice is a custom appearance. The Lab already has relative lighter/darker actions; the three-state choice UI is not implemented in this checkpoint.

### 2026-12-12 — Shiny Light Gold normal/macro texture bracket

Actual Lab A/B compared micro-roughness `0/.04/.08/.12/.16` on the 30 mm radial disc against the selected Atomic PVD image with fixed camera, Neutral studio, exposure `.92` and owner finish inputs. At normal scale `.08` makes diagonal brushing visible; `.12/.16` become coarse/wavy. The `.16` 8× macro capture confirms line direction but reveals excessive regularity. View A's owner recipe remained unchanged, reference loaded, and browser/shader errors were zero. No Lab profile or start recipe was saved; `.08` is only a candidate for later whole-surface comparison. See Master Plan §25.342, `/Users/a1234/.codex/visualizations/2026/12/12/winc-gold-microtexture-next/` and `scripts/e2e-local/calibrate/winc-gold-microtexture-next.mjs`.

Paired the Gold texture sweep with Lab Tone `−.35` and compared micro-roughness `.06/.08/.10` under the same conditions. `.08` is the most balanced grain of the three at normal scale, but remains warmer/browner than the image and retains a different rim reflection. Macro 8× exposes a regular line field, so this remains partial and no profile was saved. Zero browser/shader errors; View A stayed unchanged. The next finish task is Bright Nickel's shared environment/reflection response, then Rose Gold's radial groove visibility.

### 2026-12-12 — Bright Nickel shared-environment and geometry check

Actual Lab A/B tested the same candidate (Tone `.35`, roughness `.20`, anisotropy `.20`) on the 30 mm disc and sphere in Neutral finish-match and Editor Studio at exposure `.92`. Candidate disc mean RGB was `[201.3,193.0,179.0]` / `[120.2,113.4,102.0]`; sphere mean was `[199.6,192.6,180.7]` / `[158.6,152.0,140.7]`. No near-black pixels; the neutral sphere has `27.5%` near-white pixels. The environment response changes finish appearance markedly, while the candidate's sphere highlights still differ from its flat online target. View A and all owner inputs remained unchanged; browser/shader errors were zero. No profile saved; Bright Nickel stays partial. Details: Master Plan §25.343 and `/Users/a1234/.codex/visualizations/2026/12/12/winc-bright-nickel-cross-environment/`.

### 2026-12-12 — Rose Gold physical groove bracket

Tested radial groove pitches `.05/.10/.20 mm` at peak-to-valley depths `.002/.005/.008 mm`, with synchronized same-B baseline comparisons at normal view and 8× macro. At normal view, `.05–.10 mm` pitches changed at most three pixels above delta 2; `.20 mm` at `.008 mm` changed 610 pixels with max delta 17. Macro resolves the fine grooves and camera exit restored the exact prior pose. This confirms the normal-view visibility limit under physical dimensions and the current derivative filter; no dimensions were exaggerated or candidate profile saved. Rose Gold remains partial. Browser/shader errors zero. Evidence: Master Plan §25.344 and `/Users/a1234/.codex/visualizations/2026/12/12/winc-rose-gold-groove-bracket/`.

### 2026-12-12 — Optional Lab-controlled oxide roughness

Added optional `patinaRoughness` to the common recipe/Advanced Oxidation controls and shared planar, radial, cylinder, and volume material compiler paths. It only affects the oxide blend; leaving it unset preserves older recipes and renderer behavior. Focused tests passed `33/33`; TypeScript, production build, and `git diff --check` passed. In actual Chromium/SwiftShader A/B, Copper `.5` vs `1` oxide roughness changed `35,031` pixels (max channel delta `71`) under identical conditions; View A remained unchanged and no browser/shader errors occurred. The high end muted/flattened the mottling, so this is renderer-binding evidence rather than an accepted appearance improvement. No per-finish profile was saved. Screenshots/script: `/Users/a1234/.codex/visualizations/2026/12/12/winc-antique-copper-oxide-roughness/` and `scripts/e2e-local/calibrate/winc-antique-copper-oxide-roughness.mjs`. See Master Plan §25.345. The online target remains a digital standard, not a WINC physical sample.

### 2026-12-12 — Three deterministic finish tone choices

Replaced accumulating darker/lighter actions in Simple mode with fixed per-finish options: slightly lighter, Standard, and slightly darker. Variants are derived at `±0.05` from a separately stored per-finish Lab Standard Tone; manually editing Tone in Advanced sets a new Lab Standard, while Standard resets only Tone. Older recipe-only profile data falls back to that recipe's tone. All ten WINC finishes passed the actual browser flow for the tone choices, persisted Lab Standard, tone-only reset, Undo/Redo, profile autosave, full owner-start reset, and last-selected finish reload; no page errors. Focused material/WINC/tone tests passed `26/26`, TypeScript, and production build passed. Sources: `src/features/editor/pages/calibrationTone.ts`, `calibrationRecipeProfiles.ts`, `MaterialCalibration.tsx`, `scripts/e2e-local/unit/calibration-tone.test.mjs`, `scripts/e2e-local/unit/winc-recipes.test.mjs`, and `scripts/e2e-local/calibrate/calibration-winc-recipes.mjs`. This does not promote a finish profile or change official CYC identities.

### 2026-12-12 — Bright Nickel plate versus disc inspection

With a saved A baseline and unsaved View B candidate (Tone `.35`, roughness `.20`, anisotropy `.20`), compared the 30 mm disc and rounded rectangular plate against the Fiona McDonald online target under Neutral finish-match studio and exposure `.92`. Plate mean RGB `[201.8,193.6,179.6]` versus disc `[201.3,193.0,179.0]`; neither produced near-black pixels. The plate better matches the reference's broad flat plaque as an inspection geometry, though the candidate remains warm and its bevel too bright. No profile was saved; this is not a finish acceptance. Browser/shader errors `0`; see Master Plan §25.346, `scripts/e2e-local/calibrate/winc-bright-nickel-plate-candidate.mjs`, and `/Users/a1234/.codex/visualizations/2026/12/12/winc-bright-nickel-plate/`.

### 2026-12-12 — Shiny Light Gold tone-option A/B

Fixed the 30 mm disc, Tone standard `0`, micro-roughness `.08`, Neutral studio, exposure `.92`, camera, and Atomic PVD digital target; compared lighter/standard/darker at `+.05/0/−.05`. Mean RGB was `[166.06,152.87,122.34]`, `[165.03,148.72,111.28]`, and `[161.13,145.00,107.86]`. The UI options have a subtle real renderer effect, but do not correct the broader color/reflection mismatch. View A and all owner inputs remained unchanged, no profile saved, browser/shader errors zero. Evidence and script: Master Plan §25.347, `/Users/a1234/.codex/visualizations/2026/12/12/winc-gold-tone-variants/`, and `scripts/e2e-local/calibrate/winc-gold-tone-variants.mjs`.

### 2026-12-12 — Antique Brass cloud-pattern follow-up

The oxide-roughness sweep `.55/.65/.8/1` left the broad cloud distribution visually unchanged; candidate mean RGB remained about `[213–216,194–197,137–140]`. An edge-only `.5 mm` mask with no face patches removes the clouds, and micro-roughness `.12` adds linear grain, but the face remains too bright/yellow versus the A&H image and the flat disc cannot reproduce the reference's formed perimeter. Tone `−.40` does not resolve the hue gap. All comparisons used isolated Chromium/SwiftShader and Lab controls only; owner A baseline preserved, no profiles saved, browser/shader errors zero. Antique Brass remains partial. See Master Plan §25.348 and the `winc-antique-brass-oxide-roughness` / `winc-antique-brass-edge-grain` evidence folders and scripts.

### 2026-12-12 — Antique Silver oxide roughness bracket

Actual Lab A/B swept oxide roughness `.5/.65/.8/1` on the Antique Silver disc against the selected A&H flat-disc image, with its owner start preserved in View A and shared Neutral studio/exposure/camera fixed. Mean RGB increased from `[208.36,206.73,200.57]` to `[214.51,212.80,206.33]`, but the broad cloud pattern remains nearly unchanged and still hides the target's linear satin surface and dark formed bands. No profile saved; browser/shader errors zero. Master Plan §25.349; evidence and script: `/Users/a1234/.codex/visualizations/2026/12/12/winc-antique-silver-oxide-roughness/` and `scripts/e2e-local/calibrate/winc-antique-silver-oxide-roughness.mjs`.

### 2026-12-12 — Rose Gold radial anisotropy check

Compared `.1/.2`, then extended to `0/.4/.8` anisotropy on the same 30 mm Rose Gold radial-brush disc, online digital target, Directional inspection lighting, exposure `.92`, camera, `.08 mm` pitch and `.005 mm` groove depth. At `.4/.8`, the face develops broad spoke-shaped bands absent from the comparator; normal median luminance falls from `184.49` at zero to `134.50/127.57`, while the high end becomes harsh rather than more reference-like. Baseline and camera were preserved, no errors occurred, and no profile was saved. Keep Rose Gold partial; investigate the shared radial field/tangent response instead of raising anisotropy. Master Plan §25.350; evidence/script: `/Users/a1234/.codex/visualizations/2026/12/12/winc-rose-gold-anisotropy-bracket/` and `scripts/e2e-local/calibrate/winc-rose-gold-anisotropy.mjs`.

### 2026-12-12 — Rose Gold radial micro-roughness bracket

Actual Lab sweep of micro-roughness `0/.15/.3/.5` at fixed owner anisotropy `.1`, radial pitch `.08 mm`, depth `.005 mm`, target, directional light, exposure and camera. At `.5`, normal median luminance changes only `184.49` to `183.70`; faint radial texture is visible normally and clearer at 8×, but remains finer/lower-contrast than the comparator and gets noisy at the edge. No profile saved; camera/baseline preserved; browser/shader errors zero. Rose Gold remains partial. Master Plan §25.351; evidence/script: `/Users/a1234/.codex/visualizations/2026/12/12/winc-rose-gold-microtexture/` and `scripts/e2e-local/calibrate/winc-rose-gold-microtexture.mjs`.

### 2026-12-12 — Bright Nickel plate roughness bracket

Actual Lab comparison against the Fiona McDonald online digital target on the fixed 30 mm rounded plate, Neutral studio, exposure `.92`, fixed camera, Tone `.35`, conductor F0 `[.66,.609,.526]`, and anisotropy `.20`. Roughness `.12/.20/.32/.45` produced mean RGB `[160.1,153.2,141.5]`, `[201.8,193.6,179.6]`, `[232.9,223.4,207.5]`, `[240.0,230.0,213.3]`. `.12` too dark, `.32/.45` too bright/warm; `.20` is only the best balanced value in this bracket, not a complete match. No profile saved; browser/shader errors zero. Bright Nickel remains partial. Master Plan §25.352; evidence/script: `/Users/a1234/.codex/visualizations/2026/12/12/winc-bright-nickel-roughness-bracket/` and `scripts/e2e-local/calibrate/winc-bright-nickel-roughness-bracket.mjs`.

### 2026-12-12 — Pearl Nickel characterization and inactive film controls

The owner-selected Croft 6410 image and specification identify Pearl Nickel; additional supplier descriptions characterize Croft's finish as matte nickel with a slight yellow pearl cast, while another maker describes its own Pearl Nickel as muted, soft-sheen silver. This favors a restrained satin/dull metallic appearance and does not support pronounced rainbow iridescence. Online images are digital comparison standards, not WINC physical specimens. The owner recipe remains unchanged at pearl response `0`. In the actual Lab, Film IOR and thickness were hidden at zero response and appeared after raising response to `.2`; screenshot captured, zero page/shader errors, no profile saved. Focused tests passed `25/25`. Master Plan §25.353; source links and screenshot/script are recorded there.

### 2026-12-12 — Pearl Nickel per-finish tint choices

With its owner F0 and Pearl response `0` fixed, an actual Lab sphere bracket compared cool `#F5F8FF`, standard `#FFFFFF`, and warm `#FFF8EC` tints against the Croft 6410 digital target. Mean RGB: `[187.62,182.12,173.87]`, `[194.83,186.16,171.61]`, `[194.83,179.69,155.91]`. The cool candidate is a plausible neutral-silver user option; standard remains a warm pale nickel; the warm option is too yellow. No profile saved and no official value changed. Master Plan §25.354; captures/script recorded there.

### 2026-12-12 — Copper comparator and reference disclaimer correction

Loaded Berenson Weathered Copper as a clearly labeled supplementary digital comparator without changing the owner recipe. The current Antique Copper disc still shows a pale peach field with a broad dark oxide island versus the product image's finer copper-brown mottling; Copper remains partial. The Lab now distinguishes owner-selected primary online targets from supplementary or user-provided images and states that online images are not WINC physical samples. Focused tests `27/27`, TypeScript, build, and both primary/supplementary browser checks pass. The full reference workspace flow also confirmed 502 public product fixture rows paginate at offsets `0/250/500` with no duplicates or omissions. Master Plan §25.355; evidence: `/Users/a1234/.codex/visualizations/2026/12/12/winc-antique-copper-reference-review/` and `/Users/a1234/.codex/visualizations/2026/12/12/winc-reference-label-verification/`.

### 2026-12-12 — Antique Copper fine oxidation bracket

Actual Lab A/B varied oxidation detail, organic morphology, and frequency at 1×/2×/3×/8×, while saving and checking the unchanged owner recipe in View A. None fixed the pale peach base or gray-brown island appearance; 8× became too fine. All seven renders synchronized with zero browser/shader errors, and no profile was saved. Copper remains partial. Master Plan §25.356; screenshots/script: `/Users/a1234/.codex/visualizations/2026/12/12/winc-antique-copper-reference-detail-bracket/` and `scripts/e2e-local/calibrate/winc-antique-copper-reference-detail-bracket.mjs`.

### 2026-12-12 — Live public catalogue pagination

The read-only public catalogue check found 60 live public products over three pages (`24/24/12`), 60 unique paths, no duplicates, correct final-page disabling, and zero browser errors. No catalogue data changed. Master Plan §25.357; script: `scripts/e2e-local/calibrate/live-public-product-pagination.mjs`.

### 2026-12-12 — Pearl Nickel tone preference and Copper chromatic bracket

Pearl Nickel owner tint `#FFFFFF` versus cool `#F5F8FF` was captured at three sphere angles with F0, roughness, pearl response, light, and exposure fixed; the cool cast is subtle and stable, so it is a plausible optional user preference while owner tint stays default. Antique Copper's three editable tone/tint/oxide candidates moved away from pale pink; Muted Bronze was the closest numeric/image-crop candidate, but it remains too bright and smooth versus the selected target. No profile saved or promoted. Master Plan §§25.358–25.359; evidence folders: `/Users/a1234/.codex/visualizations/2026/12/12/winc-pearl-nickel-tone-choice-check/` and `/Users/a1234/.codex/visualizations/2026/12/12/winc-antique-copper-tone-choice-check/`.

Bright Nickel tint check: changing only the View B tint among `#FFFFFF`, `#F8F8F8`, and `#F2F6FA` lowered red bias while also darkening the plate; no candidate is clearly preferred against the uncontrolled Fiona McDonald digital image. Tint remains an adjustable Lab control; no quick tone preset is supported by this evidence. Master Plan §25.360; captures: `/Users/a1234/.codex/visualizations/2026/12/12/winc-bright-nickel-tone-choice-check/`.

### 2026-12-12 — Antique Copper oxide-origin position

Offsets `(0,0)`, `(4,4)`, `(-6,2)`, and `(8,-6)` mm only moved the existing broad gray-brown island; none improved its distribution against Metal Offcuts. Owner recipe stayed unchanged; all frames rendered with zero errors and no Lab profile was saved. Master Plan §25.361; evidence/script: `/Users/a1234/.codex/visualizations/2026/12/12/winc-antique-copper-oxide-origin-bracket/` and `scripts/e2e-local/calibrate/winc-antique-copper-oxide-origin-bracket.mjs`.

### 2026-12-12 — Antique Copper oxide-colour influence check

Lab-only View B compared the family oxide input `#2A2423` with `#46291D`, `#563321`, and `#6B432B`; the 30 mm disc, owner F0 `[.955,.638,.538]`, oxidation distribution, neutral studio, exposure, and camera were fixed. The disc region changed across the colour inputs, but only by a maximum 3–5/255 channel levels and without a visibly improved brown patina. View A and the owner recipe were preserved; no profile was saved, browser/shader errors `0`. Do not promote a Copper tone option from this evidence. Investigate the shared oxide blend/metal BRDF interaction first. Full evidence and disposition: Master Plan §25.362; captures/script: `/Users/a1234/.codex/visualizations/2026/12/12/winc-antique-copper-oxide-colour-bracket/` and `scripts/e2e-local/calibrate/winc-antique-copper-oxide-colour-bracket.mjs`.

### 2026-12-12 — Antique Copper blend-strength isolation

With colour `#6B432B` fixed, the actual Lab compared oxide material blend `0/.5/1` on the same disc; F0 `[.955,.638,.538]`, coverage `.44`, geometry, studio, exposure and camera stayed fixed. Blend `1` produced a clear oxide change (23,323 rendered preview pixels, max delta `120` vs blend `0`); at fixed full blend, changing oxide colour from `#2A2423` to `#563321` / `#6B432B` changed 13,330 / 14,696 rendered preview pixels, maximum deltas `52/77`. This confirms the controls are shader-bound and the previous subtle tint response at default blend `.5` is attenuated. Full-strength brown oxide creates overly broad, high-contrast clouds and remains unlike the selected target, so no setting or tone option was promoted. View A unchanged; zero browser/shader errors; no profile saved. Master Plan §25.363; script: `scripts/e2e-local/calibrate/winc-antique-copper-oxide-blend-bracket.mjs`; screenshots: `/Users/a1234/.codex/visualizations/2026/12/12/winc-antique-copper-oxide-blend-bracket/` and `/Users/a1234/.codex/visualizations/2026/12/12/winc-antique-copper-oxide-colour-fullblend/`.

### 2026-12-12 — Antique Brass oxide coverage × blend matrix

The actual Lab compared coverage `.25/.45/.65` across `softCoverage` and `linearBlend` on the same owner-start Brass disc and A&H digital comparator. Soft `.25` reduced the broad face clouds, while continuous blending spread lower-contrast variation; neither matched the darker brushed face, and the actual reference rings remain outside disc capability. Six recipe/frame assertions passed, View A was preserved, browser/shader errors `0`, and no profile was saved. No option was promoted. Master Plan §25.364; script `scripts/e2e-local/calibrate/winc-antique-brass-coverage-blend-bracket.mjs`; captures `/Users/a1234/.codex/visualizations/2026/12/12/winc-antique-brass-coverage-blend-bracket/`.

### 2026-12-12 — Rose Gold radial-groove test harness correction

Audit found the prior Rose Gold pitch/depth script did not select Radial lines, so its reported radial measurements were invalid for that mapping. Corrected `scripts/e2e-local/calibrate/winc-rose-gold-groove-bracket.mjs` to explicitly select and assert `brushMode: radial`, wait for the synchronized frame, and capture a full workspace. Re-ran all nine pitch/depth conditions. Normal scale was pixel-identical to the radial baseline across the grid; 8× macro resolved only the coarsest `.20 mm` pitch, with peak-to-valley depths `.002/.005/.008 mm` changing `112/5,212/9,069` pixels (max `3/90/117`). This supports subpixel filtering plus macro inspection; no physical dimensions or owner recipe were changed and no candidate was saved. Browser/shader errors `0`; camera restoration assertions passed. Master Plan §25.365; workspace/captures: `/Users/a1234/.codex/visualizations/2026/12/12/winc-rose-gold-groove-bracket-verified-radial/`.

### 2026-12-12 — Evidence gate for per-finish subtle-tone choices

Bright Nickel's existing Lab lighter/standard/darker control was confirmed on the owner-selected Fiona target and supplementary Lamberts plaque with unchanged owner F0 and View A; all six renders were synchronized and had zero browser/shader errors. The Lamberts supplier describes gold undertones plus separate polished/satin/matt processes, but that does not establish WINC shade options. Do not expose named Bright Nickel shades. Continue offering evidence-backed, editable Lab preferences only where that finish has a convincing reference; Pearl Nickel's cool tint remains a candidate, not an applied default. Master Plan §25.366; runner/screenshots: `scripts/e2e-local/calibrate/winc-bright-nickel-evidence-backed-tone-review.mjs` and `/Users/a1234/.codex/visualizations/2026/12/12/winc-bright-nickel-tone-reference-review/`.

### 2026-12-12 — Antique Copper high-coverage oxidation interaction

Actual-Lab View B crossed oxidation coverage `.65/.85/1.0` with material blend `.25/.5`, then held `.85/.35` and swept detail/morphology and 4×/8× pattern frequency. Higher coverage/brighter blend yields a copper-brown body but still broad mottles; full coverage becomes too uniform. Higher morphology frequency turns patches into leaf-like camouflage. No combination was promoted or saved; owner View A and F0 stayed unchanged, with zero browser/shader errors. Avoid further brute-force coverage sweeps; the current shared morphology family needs a better distribution approach. Master Plan §25.367; runner and captures are linked there.

### 2026-12-12 — Shared fine oxidation morphology candidate

Changed only the shared packed morphology texture channel to periodic fine multi-scale noise with restrained domain warp; the owner-start (`morphology=0`) Copper canvas crop remains pixel-identical. Moderate settings soften broad cloud edges, but high values create stipple/camouflage and none of Copper, Brass or Silver is complete. Verified the actual renderer on disc, plate, sphere and cylinder with zero browser/shader errors; focused material tests passed `28/28`, TypeScript and production build passed (existing warnings). No local profile saved or finish promoted. Master Plan §25.368 contains the exact evidence and limitations.

### 2026-12-12 — Antique Copper tone and morphology interaction

Inspected four actual-Lab A/B candidates against the selected Metal Offcuts digital appearance target. A darker copper-brown candidate (Tone `−.75`, reflectance tint `#9A9088`, oxide tint `#6B432B`, blend `.35`) looked less pink but remained too uniform at morphology `0/.25/.5`; the earlier muted-bronze candidate was too light/orange. No candidate was saved or promoted, and the owner recipe/F0 stayed unchanged. Copper remains partial pending a more suitable patina distribution. Master Plan §25.369; runner `scripts/e2e-local/calibrate/winc-antique-copper-morphology-colour-interaction.mjs`; screenshots `/Users/a1234/.codex/visualizations/2026/12/12/winc-antique-copper-morphology-colour-interaction/`.

### 2026-12-12 — Gunmetal digital-reference profile saved

Selected the existing Lab-only candidate (Tone `.55`, oxidation coverage `0`, micro-roughness `.05`) after reviewing its controlled A/B against the owner-selected PVD Technologies digital appearance target. The candidate adds the directional grain and dark-gray body seen in the reference. Applied through the Lab controls and verified its browser-local profile persisted after switching to Bright Nickel and back. The temporary A/B baseline was cleared. Owner start/F0/official identity remain untouched; no production preset was published. Screenshot evidence: `/Users/a1234/.codex/visualizations/2026/12/12/winc-gunmetal-ab-validation/gunmetal-ab-workspace-1440x900.png`. This is a digital image comparison, not a physical sample or measured factory process match. Master Plan §25.370.

### 2026-12-12 — Shiny Light Gold reflectance-tint bracket

Actual Lab compared four reflectance tints (`#FFFFFF`, `#F8F8F2`, `#F4F5E8`, `#EDF0DD`) against the selected Atomic PVD #4 Gold image while keeping Tone `−.35`, micro-roughness `.08`, 30 mm disc, neutral studio, exposure and F0 fixed. Darker tints produced predictable darker/more muted output, but none resolved the full-view reflection and grain mismatch. View A was preserved, no profile saved, browser/shader errors `0`. Do not create a named Gold shade from this one mixed-light product image; generic Lab tone choices remain available. Gold stays partial and outside the near-complete PDF. Master Plan §25.371; runner `scripts/e2e-local/calibrate/winc-gold-reflectance-tint-bracket.mjs`; screenshots `/Users/a1234/.codex/visualizations/2026/12/12/winc-gold-reflectance-tint-bracket/`.

### 2026-12-12 — Bright Nickel anisotropy refinement

Actual-Lab A/B swept anisotropy `.18/.19/.20` on both the 30 mm disc and 30×30×3 mm rounded plate, keeping Tone `.35`, roughness `.20`, owner F0, neutral studio, exposure and camera fixed. The `.20` value remains closest to the target crop colour, but all three have nearly the same excessive bevel highlight; reducing anisotropy darkens the entire face. No profile was saved, owner recipe stayed unchanged, six render frames synchronized, browser/shader errors `0`. Bright Nickel stays partial. Master Plan §25.372; runner `scripts/e2e-local/calibrate/winc-bright-nickel-anisotropy-refinement-ab.mjs`; captures `/Users/a1234/.codex/visualizations/2026/12/12/winc-bright-nickel-anisotropy-refinement/`.

### 2026-12-12 — Antique Copper blend-mode × coverage interaction

Compared four actual-Lab A/B candidates against the owner-selected Metal Offcuts digital appearance target with geometry, lighting, exposure, camera, copper F0, tone, tints, spread, detail, morphology and blend strength held fixed. At coverage `.65/.85`, `softCoverage` still showed conspicuous camouflage/cloud patches; `linearBlend` removed harsh islands and looked smoother, but too uniform to count as a match. View A remained the owner starting recipe; no Lab profile saved; browser/shader errors `0`. Copper stays partial. Master Plan §25.373; runner `scripts/e2e-local/calibrate/winc-antique-copper-morphology-blend-interaction.mjs`; captures `/Users/a1234/.codex/visualizations/2026/12/12/winc-antique-copper-morphology-blend-interaction/`.

### 2026-12-12 — Pearl Nickel clearcoat diagnostic

Actual-Lab sphere A/B against the verified Croft 6410 image compared the owner recipe with clearcoat `.15` / coat roughness `.80`; owner F0, tint, pearl response, base roughness, lighting, exposure and camera were fixed. The result had only `.7164` mean absolute channel change and no visible improvement to the soft satin response. No profile saved; Pearl Nickel remains partial. Master Plan §25.374; runner `scripts/e2e-local/calibrate/pearl-nickel-clearcoat-probe.mjs`; screenshot `/Users/a1234/.codex/visualizations/2026/12/12/winc-pearl-nickel-clearcoat-probe/pearl-nickel-clearcoat-0p15-roughness-0p80-ab-sphere-1440x900.png`.

### 2026-12-12 — Rose Gold front and radial-brush visibility

Compared the owner start with a radial-brush mode candidate at fixed physical pitch/depth, anisotropy, geometry, lighting, exposure and camera. The reference has strong sunburst grain; the candidate remained too smooth at normal and macro views. Macro exit, camera reset, recipe reset and View A preservation passed; browser/shader errors `0`; no profile saved. Rose Gold stays partial. Master Plan §25.375; runner `scripts/e2e-local/calibrate/winc-rose-gold-front-view-comparison.mjs`; captures `/Users/a1234/.codex/visualizations/2026/12/12/winc-rose-gold-front-view-comparison/`.

### 2026-12-12 — Antique Brass MO06/MO09 product mapping smoke

Loaded confirmed-scale MO06 and MO09 through the Material Lab's actual product selector with the unchanged Antique Brass owner recipe and shared volume mapping. Both rendered with zero browser/shader errors; screenshots reveal conspicuous faceting, so this is only a model-load smoke check and cannot qualify material appearance or raised-ring matching. No product records or Lab profiles changed. Master Plan §25.376; runner `scripts/e2e-local/calibrate/winc-antique-brass-public-model-smoke.mjs`; captures `/Users/a1234/.codex/visualizations/2026/12/12/winc-antique-brass-product-geometry-check/`.

### 2026-12-12 — MO06/MO09 source-normal investigation

Both original GLBs have source normals on all parsed primitives; MO06 has 23.71% and MO09 54.51% flat-normal triangles by a strict per-triangle normal-parallelism check. The Lab preserves provided normals and computes only missing normals; existing Editor screenshots also show faceted appearance. This points to source topology/normals plus target/product shape mismatch, not a missing-normal fallback introduced by the Lab. Do not blanket-smooth these models. Master Plan §25.377; original assets inspected read-only; no source asset changes.

### 2026-12-12 — Per-finish tone choices and candidate PDF review

The live Lab Simple panel provides Slightly lighter / Standard / Slightly darker at fixed `±0.05` offsets from the per-finish Lab Standard; Advanced retains direct tone and reflectance tint. The standard remains distinct from the owner recipe and Reset restores the owner start. Tone, ten-recipe and reference suites pass `29/29`. The current three-page candidate PDF was visually inspected and contains Matt Black, Brushed Nickel and Gunmetal, with online-image comparison and owner-review caveats. Recent failed-to-qualify comparisons do not change the close-candidate set, so it was not rewritten. No physical WINC sample acceptance is claimed.


### 2026-12-12 — Oxidation morphology candidate rejected; tone options confirmed

A temporary shared periodic cellular-oxide candidate was compared in the actual Material & Finish Lab against the current packed periodic-noise field using the same Antique Copper recipe, 30 mm disc, neutral studio, exposure, camera and View A owner start. Coverage quantile and periodic generation tests passed after adding low-amplitude detail to avoid quantized coverage jumps; however, the rendered repeated round islands looked artificial and worse than the existing soft clouds. Reverted the algorithm candidate; no material, profile, owner start or identity changed. Temporary runner and captures were removed after review; the post-revert focused `material-g1` suite passed `10/10`. Keep the existing per-finish Slightly lighter / Standard / Slightly darker choices around each editable Lab Standard; avoid named finish shades or new CYC codes without supporting reference evidence. A user-applied tone remains a customization with source-finish provenance, never an untouched official CYC recipe.


### 2026-12-12 — Admin product list paging revalidated

Against a fresh isolated local Supabase stack, the actual authenticated Admin Products UI loaded 1,105 synthetic rows through ranges `0–499`, `500–999`, and `1000–1499`; it rendered 23 pages of 50, with 5 on the last page. Page selection survived navigation, the final Next control was disabled, and searching the final item reset to one result. Browser errors `0`. Page 1 and 23 screenshots were inspected then removed; temporary runner and scratch stack were cleaned up. This is mocked catalogue data, not a live production count. The current hook still loads all rows before client-side filtering/paging, so server-side filtered pagination remains a scale improvement for larger bulk uploads. See Master Plan §25.380.


### 2026-12-12 — Bright Nickel angle and Shiny Light Gold groove pitch review

Bright Nickel: actual Lab plate comparison of Ring directions `0/45/90/135°` found the existing `0°` closest to the selected online image; other angles either darkened/flattened the surface or created a broad diagonal highlight. Shiny Light Gold: actual Lab pitch comparison `.08/.16/.24/.32 mm` at fixed `.005 mm` depth made the coarser grain more detectable, but no candidate was visually close enough to save. Both preserved owner starts and View A, saved no profile and reported zero browser/shader errors. Temporary screenshots were removed after visual review. Use the clearer circular Franz Viegener gold image for a future grain-only comparison; keep both finishes ACTIVE/PARTIAL. Details in Master Plan §25.381.


### 2026-12-12 — Antique Copper clearcoat diagnostic

Actual Lab A/B varied clearcoat `0/.15/.30/.50` against the selected Metal Offcuts digital image, holding the 30 mm disc, neutral studio, exposure, camera, copper F0 and owner-start View A fixed. The renderer response increased with coat weight, but visual review found no meaningful improvement: the candidate stayed pale peach/clouded versus the darker mottled target. No profile saved; browser/shader errors `0`; temporary script/captures removed. Existing Lab-only colour, oxide distribution, roughness, coverage, morphology and other plausible controls have also been tested without a passing result. Copper remains ACTIVE/PARTIAL and likely needs broader shared renderer/material-model work. See Master Plan §25.382.


### 2026-12-12 — Gold grain direction on supplemental circular swatch

Compared linear-brush directions `0°/90°` at pitches `.24/.32 mm` against the existing Franz Viegener circular Brushed Gold PVD digital comparator. The 90° direction gives vertical grain aligned with the swatch image; pitch .32 is a little coarser. Broad colour was nearly unchanged and the warmer supplemental target is not the selected Atomic primary, so no profile or official recipe was changed. Gold remains partial. Temporary captures/runner removed. See Master Plan §25.383.


### 2026-12-12 — Pearl Nickel digital-reference audit

A read-only source review found no clearly better primary than Croft 6410, whose direct image is already verified at 1033×1033. Croft's official PRL page identifies matte nickel over brass with a subtle yellow pearl cast and shows other product imagery, but the assets are curved/knurled hardware, not isolated chips, and their pixel dimensions were not verified. Keep the 6410 primary; consider other images only as supplemental after loading and visually checking them in the Lab. No files or profiles changed beyond this documentation. See Master Plan §25.384.


### 2026-12-12 — Rose Gold radial-surface reference research

TOTO's GF-series material identifies separate Polished Rose Gold and Brushed Rose Gold finishes, and its catalog shows a circular radial-brushed control face. This may be a stronger qualitative geometry/grain comparator than the current Ma Salle de Bain sample, but the image includes product branding/indicators and catalog lighting; no embedded resolution or physical diameter was verified. Keep the current primary unchanged until the exact view is available and validated in the Lab. No code, recipe or reference record changed. See Master Plan §25.385.


### 2026-12-12 — Rose Gold linear-brush supplemental reference

Added the Verotti Brushed Rose Gold (BRG) isolated circular digital sample as a supplementary Lab reference. Its 1280×1280 image visibly presents vertical linear grain, which complements—but does not replace—the selected Ma Salle radial-brush comparison. Material/process and capture conditions remain uncontrolled. Reference regression tests pass 21/21; no recipe/profile changed. See Master Plan §25.386.


### 2026-12-12 — Ten-finish tone controls browser check

In a fresh isolated browser context, exercised `Slightly lighter` and `Standard` on all ten Lab finish entries. Each `+0.05` adjustment updated the candidate renderer state; View A stayed unchanged and Standard restored the original Tone. Zero browser/shader errors. Online image requests were stubbed, so this is interaction evidence only, not visual-match acceptance. No profile was persisted. See Master Plan §25.387.


### 2026-12-12 — Visual chips for Lab tone options

Added renderer-derived colour chips to the existing per-finish lighter/standard/darker controls. The chip uses the finish tint, F0 where present, sRGB conversion and shared OKLab tone formula; it does not create factory variants. Unit tests passed 3/3, TypeScript passed, build passed with existing dependency/CSS/chunk warnings, and an isolated Lab browser check showed distinct chips for all ten recipes with zero browser/shader errors. Product reference images were stubbed because this is control verification, not appearance matching. No profiles or official starts changed. See Master Plan §25.388.


### 2026-12-12 — Simple-mode oxidation looks and actual Lab review

Added three generic, user-adjustable Lab oxidation looks (Broad patches, Fine mottling, Edge-aged). Each is one undoable/redoable recipe edit and preserves material identity/F0 inputs. Actual Lab A/B on Antique Brass and Antique Copper, fixed disc/studio/exposure/camera and selected online references produced six screenshots with zero browser/shader errors and unchanged View A. Fine mottling disperses the broadest clouds but still reads mottled/camouflage-like; Edge-aged removes face clouds but is too smooth. Undo/Redo and per-finish auto-save/reload after switching recipes passed in an isolated browser profile. No profile or recipe was promoted; both finishes remain partial. Focused tests passed 15/15; TypeScript and build passed with existing warnings. Evidence: `/Users/a1234/.codex/visualizations/2026/12/12/winc-oxidation-look-options-reviewed-1797032396965/`. Cavari's 2000×2000 Antique Brass chip image was researched and rejected as a primary/alternate because the branded, perspective-rounded sample's highlights are geometry-driven; current A&H flat disc remains the clearer material-face comparator. See Master Plan §25.389.

### 2026-12-12 — Oxidation-look recipe-shape regression correction

Strengthened the broad-patches unit assertion to require exact equality with the current WINC Antique Brass starting recipe. The new assertion caught optional edge-only properties being emitted as `undefined`; removed them from the shared look input before applying a pattern. Focused material/tone/look tests pass 15/15, TypeScript and `git diff --check` pass, and the production build passes with existing Browserslist, Tailwind ambiguity and bundle-size warnings. No owner profile, recipe or official identity was changed. See Master Plan §25.389.

### 2026-12-12 — Rose Gold radial-brush supplemental reference

Added a visually reviewed Radomonte Roseè PVD radial-brushed disc as a Lab alternate while keeping Ma Salle as primary. The 393×393 source is useful for brushing direction and broad character; concentric raised rings and central reflection limit face-colour comparison. The Lab route's alternate selector and non-WINC disclaimer passed an isolated browser flow (image bytes stubbed); reference tests pass 22/22, TypeScript and build pass. No recipe/profile changed. See Master Plan §25.390.

Follow-up directly loaded the 393×393 remote image inside the Lab. The actual A/B preserved owner-start View A and changed only View B from linear to radial brushing; F0 and other recipe fields stayed fixed. Image attribution/disclaimer and synced canvases passed; browser/shader errors were zero, and Macro exit restored zoom. The radial View B remains smooth in normal view and at centered Macro; singularity filtering makes that center a poor detail-inspection location. No profile persisted. Actual A/B and macro screenshots: `/Users/a1234/.codex/visualizations/2026/12/12/winc-rose-gold-radomonte-lab-review-1797033204/`. Next investigate off-origin radial Macro inspection, not stronger physical groove settings. See Master Plan §25.391.

### 2026-12-12 — Pearl Nickel microtexture candidate

Tested the only still-plausible narrow candidate, Lab-only micro-roughness `.035`, against Croft 6410 with owner-start View A and fixed 30 mm disc, camera, neutral studio and exposure. Normal canvas delta: 12,319 pixels >2 (max 164, MAE 1.4785); macro: 42,655 (max 51, MAE 5.94967). View A/recipe stayed unchanged; macro camera restored; zero browser/shader errors; profile was discarded. Visual review found visible diagonal streaks unsupported by the selected product photo, so no candidate was promoted. Evidence: `/Users/a1234/.codex/visualizations/2026/12/12/winc-pearl-nickel-microtexture-check-1797033647/`; reproducible script `scripts/e2e-local/calibrate/pearl-nickel-microtexture-check.mjs`. Pearl response remains at owner value zero. See Master Plan §25.392.

### 2026-12-12 — Shiny Light Gold Zephra digital comparator

Added Zephra's verified 900×900 PVD Brushed Gold sample as a supplementary comparator; Atomic remains primary. Actual Lab A/B confirmed 90° brushing aligns vertical grain better, but the candidate remains too muted/olive. Adding Tone `+0.20` washed it toward silver and was rejected. Fixed conditions, owner View A unchanged, zero browser/shader errors, no profile saved, and no F0/global-lighting changes. Reference tests passed 23/23; the 10-finish route/workflow check passed using deterministic image stubs (so it verifies wiring/attribution, not all remote image payloads), and direct Zephra A/B loaded the 900×900 source. TypeScript and build passed with existing Browserslist, Tailwind and large-chunk warnings. Gold remains partial; next test only restrained Lab reflectance-tint choices. Evidence and limits are documented in Master Plan §25.393; the source is explicitly not a WINC physical sample or colorimetric standard.

Follow-up bracketed Lab reflectance tint `#FFF7EB` and `#FFF0D8` while keeping owner F0 and all other parameters fixed (except the already reviewed grain settings in View B). Both visibly warmed the render; the lighter tint looked more restrained, but still appeared darker and more saturated than the Zephra coupon. No profile or preset was saved. See Master Plan §25.394; Gold remains partial.

### 2026-12-12 — Off-centre Rose Gold Macro inspection

Enabled screen-space panning in the calibration viewport and showed right-drag/two-finger pan guidance. Actual Lab A/B verification on the Rose Gold radial disc panned the 8× Macro view to `[-8.825885, 4.308000, 3.838450] mm`; A/B targets stayed synchronized and exiting Macro restored the exact pre-Macro pose. The off-centre capture makes radial detail visible beyond the singularity, but does not constitute a Rose Gold match. Browser/shader errors `0`, F0/owner recipe unchanged, TypeScript and build pass (existing warnings). Evidence: `/Users/a1234/.codex/visualizations/2026/12/12/winc-rose-gold-radomonte-lab-review-1797033204/rose-gold-radomonte-radial-offcentre-macro8-1440x900.png`; report and runner at Master Plan §25.395 and `scripts/e2e-local/calibrate/rose-gold-radomonte-reference.mjs`.

### 2026-12-12 — Reconcile next finish-engine work

Read-only cross-finish audit reused the existing Antique Brass oxidation, Bright Nickel BRDF/lighting and Pearl Nickel optical evidence; no duplicate slider sweeps ran. Brass's edge-only mode resolves broad face clouds but leaves a smooth bright face, while fine patterns become artificial speckle. Nickel's centre tone is close on the plate, but the bevel and full reflection remain mismatched; Fiona's selected page says un-lacquered, so clearcoat is not a justified correction. Pearl film response and other ordinary controls do not support iridescence from the available single-view comparators. No recipes or profiles changed. Next engineering work is a shared reflection-response diagnostic with representative near-complete regression checks; Pearl requires better multi-angle digital imagery before further optical tuning. See Master Plan §25.396.

### 2026-12-12 — Official Pearl Nickel reference interpretation

Verified Croft's own Finishes & Patinas Guide and 6410 Oval Cabinet Knob page. Croft describes PRL as matt nickel plating over brass, a dull finish with a hint of yellow pearls; this supports warm matte metallic appearance, not angle-dependent iridescence. Existing actual-Lab roughness comparison already covered `.42/.55/.68`: `.42` retained the best contrast, `.55` only weakly softened the highlight, and `.68` was too bright/flat. Keep the WINC pearl-response default at zero and do not repeat tint, roughness, thin-film, clearcoat or microtexture tests against this same image. Keep Pearl Nickel partial until a better isolated digital comparator or new evidence supports another appearance dimension; multi-angle imagery is only relevant if a future source supports angle-dependent colour shift. No recipe, profile or app code changed. Online Croft imagery remains a digital comparator, not a WINC physical sample. Sources and exact disposition: Master Plan §§25.296, 25.397.

### 2026-12-12 — Current ten-recipe reflection matrix

Re-ran the shared-environment matrix on the current local rendering path after disc radial and volume product mappings were added: 40 frames, ten recipes × disc/sphere × Balanced/Editor Studio, zero browser/shader errors. Results are documented in Master Plan §25.398. Current Balanced versus Editor Studio still creates incompatible cross-finish tradeoffs: the disc Brushed Nickel stays near-white (median 246.6/243.8), while Gunmetal and Matt Black become near-black under Studio; sphere response also differs sharply from disc. Browser-only `narrow-low` and `mid-neutral` PMREM candidates were retested against the current code and rejected: both leave dark finishes more than 92% near-black, while either retaining nickel clipping or only partially reducing it. No lighting/exposure/recipe change was made. Keep environments shared and proceed with only reference-supported material inputs; do not use global illumination to compensate for individual finish mismatch.

### 2026-12-12 — Preview environment reflection strength

Added a preview-only `Environment reflection strength` control (0–2, default 1), applying Three.js r162 `MeshPhysicalMaterial.envMapIntensity` equally to A/B scenes. It is outside recipe/profile/history, and Reset match conditions restores 1. Actual Bright Nickel sphere A/B verification showed visible pixel changes at `.5` (89,571 pixels; mean absolute channel delta 24.54) and `1.5` (89,544; 13.76); recipe values stayed byte-identical, A/B strength matched, and reset worked. Lighting azimuth/elevation and exposure remained active; browser/shader errors 0. TypeScript, script syntax and diff checks pass. No finish or PMREM defaults changed. See Master Plan §25.399 and `scripts/e2e-local/calibrate/calibration-lighting-controls.mjs`.

### 2026-12-12 — Ten-finish reflection-strength binding check

With one fixed 277×420 A/B disc viewport, Balanced neutral studio, default camera and exposure `.92`, all ten finish assignments visibly responded to shared preview reflection strength `.5/1/1.5`. Recipe and finish assignment stayed unchanged; browser/page/shader errors `0`. Per-finish RGB crop measurements and interpretation are in Master Plan §25.400. The response range shows why this remains a common inspection setting rather than per-finish lighting compensation: dark Gunmetal/Matt Black remain dark at low strength and Brushed Nickel remains near-white at high strength. No finish was promoted or changed.

### 2026-12-12 — Ten primary reference image quality review

Reloaded and visually inspected all ten current Lab primary reference images: all `10/10` decode successfully. Their useful appearance evidence and geometry/lighting limitations are recorded per finish in Master Plan §25.401, with the 1600×1120 contact sheet at `/Users/a1234/.codex/visualizations/2026/12/12/winc-10-primary-reference-audit/WINC-10-primary-reference-image-quality-1600x1120.png`. Image resolution was not treated as proof of colourimetric quality. No reference was replaced; all remain online digital comparators, not WINC factory samples. No application or catalogue data changed.

### 2026-12-12 — Antique Brass and Silver supplemental Lab references

Added a face-on Rutland Antique Brass sample and an Elegant Kitchen and Bath Antique Silver brushed tile as supplemental references. Both images loaded from their actual source URLs in the actual Lab with correct dimensions, attribution/context and supplementary/non-WINC disclosure; browser/shader errors `0`. Reproducible browser runner: `scripts/e2e-local/calibrate/calibration-reference-candidate-smoke.mjs`; reference-pane captures are under `/Users/a1234/.codex/visualizations/2026/12/12/winc-reference-candidate-lab-check/`. Existing primary targets and owner starts remain unchanged. BrassArt's alternate image was discarded after Chromium ORB blocked it in the Lab; the inspected British Ironmongery Pearl Nickel group image did not improve on Croft's primary. Focused reference tests pass `25/25`; no profile or catalogue data changed. See Master Plan §25.402.

### 2026-12-12 — Antique Silver isolated-face oxidation follow-up

Rechecked oxide roughness `0.50/0.65/0.80/1.00` against the newly loaded Elegant Kitchen and Bath isolated brushed alternate, keeping the owner recipe in View A and shared 30 mm disc/Neutral studio/exposure `.92` conditions fixed. Mean RGB changed only from `[208.36,206.73,200.57]` to `[214.51,212.80,206.33]`; broad gray clouds remained, so no candidate was saved or promoted. Full Lab evidence and limitations are in Master Plan §25.403 and `/Users/a1234/.codex/visualizations/2026/12/12/winc-antique-silver-ekb-oxide-roughness/`. Browser/shader errors `0`.

Compared the existing `Broad patches`, `Fine mottling`, and `Edge-aged` oxidation looks against the same face-on alternate. Fine mottling became too granular; edge-aged removed face patches but left a bright, featureless center; broad patches retained the original clouds. View A and owner recipe were unchanged, no profile saved, browser/shader errors `0`. Captures: `/Users/a1234/.codex/visualizations/2026/12/12/winc-antique-silver-ekb-morphology/`. See Master Plan §25.404; next work needs a shared, continuous oxidation distribution that avoids both broad-cloud and dense-speckle extremes, then cross-check Brass/Copper/Silver.

### 2026-12-12 — Ten-finish quick tone control check

Actual Chromium/SwiftShader Lab check of all ten recipes confirmed `Slightly lighter` and `Slightly darker` update the selected state and rendered canvas for every finish. Current ephemeral Lab Standards were `0.00`, yielding tone `+0.05/−0.05`; the run did not save profiles or change owner values. This proves the shared controls work, not that either alternate is visually accepted for every finish. See Master Plan §25.405.

### 2026-12-12 — Rose Gold radial-brush resolution check

On the same Ma Salle de Bain target and fixed 30 mm disc conditions, anisotropy `.11/.12` produced no normal-view pixels beyond delta 2 versus owner `.10`; `.13` changed only 105 pixels (maximum delta 4), and centered macro remained unchanged. A temporary DPR 2 canvas doubled drawing-buffer dimensions but did not reveal the physical radial grooves; source was returned to `dpr={1}` to avoid fourfold pixel work with no finish improvement. View A/camera stayed intact and browser/shader errors were 0. Incomplete duplicate captures were cleaned up; retained comparison evidence: `/Users/a1234/.codex/visualizations/2026/12/12/winc-rose-gold-anisotropy-fine-metrics/` and `/Users/a1234/.codex/visualizations/2026/12/12/winc-rose-gold-dpr-check/`. See Master Plan §25.406.

### 2026-12-12 — Focused Lab inspection viewport

Added a Lab-only full-screen Focus Preview with device-pixel-ratio rendering capped at 2, a clear exit button and Escape handling. It temporarily exits A/B and restores the prior comparison, without changing the selected recipe or stored camera pose. Tall/narrow previews now fit the full specimen by adjusting only the live render camera distance; orbit changes are normalized back to the shared stored camera state. Actual Chromium/SwiftShader check passed at 1440×900 and 390×844: desktop canvas 2880×1800, mobile 780×1688, mobile camera distance factor 2.164, recipe/pose preserved, comparison/button/Escape restoration passed, browser/shader errors 0. `npx tsc --noEmit`, production build, and `git diff --check` passed. The mobile specimen now fits but is smaller by default; use pinch/orbit or 8× Macro for fine surface detail. Screenshots, runner and full details: Master Plan §25.407 and `/Users/a1234/.codex/visualizations/2026/12/12/winc-rose-gold-focused-preview/`.

### 2026-12-12 — Material Lab catalogue paging recheck

Re-ran the full Lab browser flow after recent editor changes. Product selector pages at offsets `0/250/500` returned 502 unique mocked rows with no omissions; later-page search worked. The unconfirmed-scale model stayed blocked, while the confirmed 20.00 mm OBJ fixture rendered. Ten recipes, oxidation/micro-roughness effect, colour parser, references, A/B, and mobile overflow all passed with zero browser errors. Reference images were 2×2 test stubs, so this verifies workflow only, not finish similarity or live catalogue counts. No product or catalogue records changed. Master Plan §25.408; runner `scripts/e2e-local/calibrate/calibration-reference-workspace.mjs`.

### 2026-12-12 — Oxidation morphology candidate against the online references

Compared the generic `Medium mottling` Lab option against selected online references for Antique Brass, Antique Copper and Antique Silver on a 30 mm disc and sphere. With lighting, camera, exposure, owner coverage/Age, F0 and metal roughness fixed, the candidate visibly changed both geometries and reduced Antique Brass's broad clouds. It remains a candidate: the Brass render is still cloudier and more uniformly mottled than the available reference, and Copper/Silver need visual review. No per-finish Lab profiles or owner starting recipes were changed. Screenshots and pixel counts are in Master Plan §25.409 and `/Users/a1234/.codex/visualizations/2026/12/12/winc-oxidation-medium-morphology-candidate/`.

The shared packed morphology field implementation changed. Default recipe screenshot hashes are unchanged (`23/23`), but those captures do not prove historical parity. See Master Plan §25.410 for the subsequent compatibility correction: the old G channel is now byte-identical, version-1 profiles infer the old/new field mode, and actual browser checks loaded both profile classes with zero shader/browser errors. The ten-finish visual goal remains open because the Brass candidate is still too clouded and the other finishes need review. Online images are digital appearance comparators, not WINC physical samples.

Focused material, WINC profile migration, and oxidation-look tests pass `19/19`; TypeScript, E2E script syntax checks, production build, and diff check pass. Existing Browserslist, Tailwind utility ambiguity, and large-chunk warnings remain unchanged.


### 2026-12-12 — Soft-island oxidation candidate review

The follow-up `Soft islands` candidate rendered on Antique Brass/Copper/Silver discs and product-local spheres with fixed owner coverage, F0, roughness, camera, studio and exposure; pixel deltas confirm active bindings and browser/shader errors were zero. Visual review rejected the result: Brass remains cloudy and Copper/Silver show repeated rounded spots. No Lab profiles were saved. The Lab labels it `Experimental — rounded islands`; continue toward irregular correlated boundaries and do not claim a match. Evidence and measurements: Master Plan §25.411 and `/Users/a1234/.codex/visualizations/2026/12/12/winc-patina-soft-islands/`.

### 2026-12-12 — Oxidation coverage threshold correction

Corrected the quantile calculation so mixed thresholds preserve same-texel correlation, use the same morphology channels as the shader and account for scaled island sampling. Added regression coverage for organic and island fields. The 23 focused finish/material tests pass; TypeScript and production build pass. Actual browser A/B still rejects the round-island visual pattern, so this is a correctness fix rather than a finish match. See Master Plan §25.412 and `/Users/a1234/.codex/visualizations/2026/12/12/winc-patina-corrected-threshold/`.

The post-fix `Medium mottling` GPU regression also passes on Brass/Copper/Silver discs and product-local spheres with no shader errors. The corrected pattern remains too cloud-like against the selected digital targets; no finish profile was retained. Measurements and screenshots are recorded in Master Plan §25.412 and `/Users/a1234/.codex/visualizations/2026/12/12/winc-organic-threshold-regression/`.

### 2026-12-12 — Per-finish tone profiles survive finish switching

Fixed profile clearing so resetting/selecting a default finish cannot erase another finish's saved Standard tone. The WINC profile unit suite passes `8/8`; an actual Lab browser flow saved Gold `+0.05` and Nickel `−0.05` independently, switched between them, and restored both with zero browser errors. See Master Plan §25.413.

### 2026-12-12 — Casson Antique Brass flat-tile comparator

Added Casson Hardware's labeled Antique Brass flat tile as a supplementary Lab reference while retaining A&H as primary. Actual Lab loaded the 1024×1024 image and verified source attribution and non-WINC supplemental context. It shows an even brown-gold face with fine horizontal brushing and little visible oxidation, so use for hue/grain context only. Reference tests passed `25/25`, Chromium reference smoke passed for Casson plus existing Brass/Silver candidates with zero browser/shader errors, and TypeScript passed. Screenshots and remaining comparison limits: Master Plan §25.414 and `/Users/a1234/.codex/visualizations/2026/12/12/winc-reference-candidate-lab-check/`.

### 2026-12-12 — Rejected stronger patina warp candidate

Actual Lab tested shared periodic warp amplitude 6→24 on Antique Brass/Copper/Silver discs and spheres using the same adjustable `Medium mottling` inputs, owner recipes in A and fixed camera, environment, exposure, coverage, F0 and roughness. All six shader previews compiled and changed visibly; the stronger warp did not remove clouds or improve all three references, and curved spheres showed projection zones/edge moiré. Restored amplitude 6 and retained no profile. Evidence: Master Plan §25.415 and `/Users/a1234/.codex/visualizations/2026/12/12/winc-patina-warp24-cross-finish/`.

### 2026-12-12 — Rejected variable-radius and Voronoi oxidation fields

Two shared patina alternatives were reviewed on Antique Brass/Copper/Silver discs and spheres in the actual Lab. Variable-radius blobs remained round spots; the Voronoi field appeared as geometric/camouflage blocks and smooth sphere partitions. All six previews for each candidate rendered without browser/shader errors and changed visibly; no recipe/profile was saved. Restored the prior island function. Evidence and exact measurements: Master Plan §25.416 and the `winc-patina-variable-islands/` and `winc-patina-voronoi-patches/` folders.

### 2026-12-12 — Parallel review consolidated across all ten WINC finishes

Three read-only parallel reviews checked current evidence for all ten finish families. No profile or application source was changed by the reviewers. The consolidated statuses, highest-value next checks and rejected repeat tests are in Master Plan §25.417. Two digital candidates remain near-complete (Brushed Nickel and Matt Black); Gunmetal has a saved Lab-only candidate but still needs broader geometry/texture qualification; the remaining seven are active/partial. Before the next Brass/Copper/Silver oxidation implementation, define target patch scale/distribution from the selected digital references; successive cloud, cell and dense-mottle fields have been rejected. Owner online images remain digital appearance targets, not WINC sample photographs.

### 2026-12-12 — Additional oxidation field trial rejected

A shared deterministic correlated-noise patina trial changed the Antique Brass disc from broad clouds to dense cloudy mottles, but remained visually busy. The independent browser run did not qualify all three aged finishes or sphere mapping, so no cross-finish pass is claimed. The trial code and Lab option were removed; no owner recipe or saved profile changed. The next oxidation trial should begin with explicit reference-derived patch scale/distribution requirements. See Master Plan §25.418.

### 2026-12-12 — Product pagination and Lab workflow rechecked

The current local public list returned 60 products in `24/24/12` pages with 60 unique paths, no duplicates, final Next disabled, and zero browser page errors. The actual Lab workflow passed ten recipe selectors, colour and swatch controls, Simple/Advanced, oxidation/micro-roughness response, saved-reference flows, A/B, and scale gating. Its synthetic product picker returned 502 unique rows across offsets `0/250/500`; an unconfirmed model remained blocked and the confirmed 20 mm OBJ fixture rendered. Mobile overflow and browser/shader errors were zero. Reference images in this workflow are 2×2 test stubs, so it is behavior evidence only. See Master Plan §25.419.

### 2026-12-12 — Gold and Bright Nickel candidate recheck

On Shiny Light Gold, the owner recipe versus one unsaved Lab candidate (`microRoughness .04`, brush direction `90°`) was compared against the actual selected Atomic PVD image on a 30 mm disc, fixed Balanced studio and `.92` exposure. Directional grain became visible with zero browser/shader errors; tone/reflection remain weakly comparable because the Atomic sheet is tilted and green/olive. No profile was saved. Bright Nickel's existing Tone `.35` / roughness `.20` / anisotropy `.20` candidate was rechecked on the rounded plate and remains warm/pale versus the selected image; it was not promoted. See Master Plan §25.420 and its evidence paths.

### 2026-12-12 — Pearl Nickel reference search

Reviewed supplier/catalog alternatives for a face-on Pearl Nickel sample. The current Croft description is useful for matte, warm pale-nickel character but its product photo is rounded hardware on wood. Other candidates show multiple installed parts or small catalog variants and do not isolate hue/reflectance or support iridescence. No alternative was added to the Lab; owner Pearl Amount stays zero. See Master Plan §25.421.

### 2026-12-12 — Gunmetal and three finish candidate follow-ups

Gunmetal Tone `.55` / oxide `0` / micro-roughness `.05` now has actual Lab A/B evidence on the disc, sphere and sphere macro, with its 1920×1266 third-party digital target loaded. It is closer on the disc, but sphere highlights and macro streaks remain unqualified; the candidate was not saved. Shiny Light Gold's direction `90°` / pitch `.32 mm` candidate adds normal-view grain but loses groove detail at 8× macro and was rejected. Matt Black roughness `.68` was already the owner value; a disc/sphere/macro check adds evidence but no new adjustment. Bright Nickel remains warm/pale against its target, and no suitable isolated Pearl Nickel comparator was found. See Master Plan §§25.422–25.425; captures are in the referenced dated visualization directories. No source code or finish profiles were changed in these follow-ups.

Rose Gold's Lab-only Linear-vs-Radial A/B confirms radial brushing is visible off-centre at 8× Macro but not at normal scale; do not exaggerate the physical groove or anisotropy settings. Its online disc comparators contain raised rings and are not flat-face/physical WINC standards. Bright Nickel's main issue is the full-face reflection and bevel/rim footprint, not another tone bracket. See Master Plan §25.426 and §25.425. No source, recipe or persisted profile changed.

Antique Copper's single existing-control A/B bracket (`spread .50`, `morphology .50`, `frequency .25`) estimates `2.56–7.68 mm` field wavelength and visibly darkens only separated lower-edge patches; its body remains too pink/pale versus the full-disc digital reference. It was not saved. The current controls do not directly specify patch diameter; do not add a finish-specific hardcoded correction. See Master Plan §25.427 and `/Users/a1234/.codex/visualizations/2026/12/12/winc-copper-soft-connected-scale-bracket/`.

Added an Advanced Lab control for the estimated morphology wavelength-band centre in millimetres. It converts to the existing persisted frequency value and keeps the recipe schema/shared shader unchanged; the UI explicitly distinguishes wavelength from patch diameter. Focused mapping/oxidation/R5 tests pass `24/24`, TypeScript and production build pass. Actual Lab A/B verifies a `4.40 mm` centre target maps to `2.54–7.62 mm` estimated range, changes only morphology frequency, changes `34,549` pixels, preserves A, and reports zero browser/shader errors. No per-finish profile was saved by the isolated run. See Master Plan §25.428, screenshot `/Users/a1234/.codex/visualizations/2026/12/12/winc-patina-target-center-control/antique-copper-target-band-center-4p4mm-ab-1440x900.png`, utility/test `src/features/editor/lib/materials/patinaMapping.ts` and `scripts/e2e-local/unit/patina-mapping.test.mjs`, and runner `scripts/e2e-local/calibrate/winc-antique-copper-target-band-center.mjs`.

The interactive browser verified one slider drag as one history transaction on Antique Copper: centre `1.11→4.39 mm`, one Undo restored `1.11 mm`, and one Redo restored `4.39 mm`. The owner recipe was restored afterward, the temporary A baseline was cleared, A/B was exited, and reload preserved the previous Gunmetal `.55` profile with Undo/Redo disabled. Browser console errors: `0`. Before/after views were observed at 1280×720 in the browser session but were not saved as PNG files. The separate headless runner remains unreliable with the two live 3D previews and is not counted as passed. See Master Plan §25.429 and `scripts/e2e-local/calibrate/winc-antique-copper-target-band-center.mjs`.

Rechecked the near-complete-only PDF against the current status matrix and removed its stale third Gunmetal page, since Gunmetal remains ACTIVE/PARTIAL. The refreshed report contains only Matt Black and Brushed Nickel, both labelled candidate / pending owner review; the online images are identified as digital appearance standards. Final two-page landscape PDF at `/Users/a1234/Downloads/WINC-Material-Finish-Lab-Latest-Review.pdf`, 661,813 bytes, SHA-256 `23de63a8c6354927812394c7677def065fad933fdb9af96f5f2504c15a1d0611`. Both pages rendered and inspected. No recipe/profile changed. Master Plan §25.430.

Independent finish-by-finish online-reference reviews now cover all ten recipes. Findings distinguish finish classes and use cases: light-gold tone versus polished response; Bright Nickel mirror reflection versus satin/brushed nickel; brushed Gunmetal PVD texture versus gloss response; Rose Gold's illustrative Châtelet image versus Atomic PVD's linear-brush sample; Pearl Nickel satin/matte character without unproven angle-shift; dielectric powder-coat Matt Black versus metallic F0; and separate aged-metal process variants. `calibrationReferences.ts` now exposes the new comparators inside the Lab, without hardcoding appearance corrections or changing owner recipes/profiles. Antique Silver's primary image uses a 932×932 source for the same A&H sample. Focused reference tests pass `26/26`, `npx tsc --noEmit` passes, scoped `git diff --check` passes. See Master Plan §25.431.

### 2026-12-12 — Ten-finish review and alternate-reference browser check

Used separate finish-focused review chats to reconcile the existing evidence for all ten finishes; reviews were read-only. No material recipe, profile, shader, or official identity changed. The conclusions and exact next evidence gates are in Master Plan §25.432. In short: do not repeat unsuccessful parameter sweeps on Gold, Bright Nickel, Antique Brass, Antique Copper, Antique Silver, or Pearl Nickel; retain Gunmetal and Rose Gold as partial candidates; Brushed Nickel's near-complete candidate awaits owner review; Matt Black has existing normal/macro evidence against Watermark Designs, but the newly added Hem/Cedar comparisons still need fixed-condition comparison; Pearl response stays zero absent multi-angle evidence.

In the actual local Lab route, loaded each of the nine newly added alternate online images. All nine updated their image label/source and showed no load-failure alert; reloading the primary restored the selected target. This confirms those alternate image paths load in the Lab, not that every primary URL was newly refetched. The prior browser state was restored: Gunmetal, Tone `.55`, Neutral studio, A/B off, and the PVD Technologies primary image. No material controls were changed. The shared-condition all-ten render comparison remains pending. `calibration-references.test.mjs` was rerun and passed `26/26`; `npx tsc --noEmit` had passed for the registry update; no broader tests were rerun for this documentation-only checkpoint.

**Next:** audit dated captures against the present Lab profiles and common lighting/camera; take only missing shared-condition views. Review the two near-complete digital candidates (Brushed Nickel and Matt Black) for owner acceptance. Keep all tuning in editable Lab profiles, not recipe source maps. Online references are the accepted digital comparison standard, with source differences disclosed; no physical factory sample comparison is claimed.

### 2026-12-12 — Localized Antique Brass oxidation edge control

The per-finish reviews remain consolidated in Master Plan §25.432. Implemented a generic, editable Lab-only oxidation edge-breakup control after rejecting its first whole-field-noise version: the renderer now applies bounded displacement only around the threshold boundary, with deterministic threshold recalculation. All owner recipe defaults remain `0`; no finish profile was saved. Focused G1/R5 material tests passed `30/30`, TypeScript passed, and the production build passed with existing Browserslist/Tailwind/chunk-size warnings. In the isolated Lab browser, zero edge breakup produced `0` changed pixels against the same View B baseline; `.25/.5/.75/1` produced `9,228/13,744/16,365/18,207` changed pixels. Disc and sphere ran without browser/shader errors. The main Antique Brass cloud pattern remains visually wrong; the generic control did not make that finish complete. The Edge-aged look preview was too clean. Do not save either candidate. Evidence and status: Master Plan §25.433 and `/Users/a1234/.codex/visualizations/2026/12/12/winc-antique-brass-boundary-localized/`.

**Next:** complete the shared-condition ten-finish capture audit; present only Brushed Nickel and Matt Black as digital candidates for owner review; keep other finishes partial pending reference-backed tuning. Online images remain the appearance standard and are not claimed to be WINC physical samples.

### 2026-12-12 — Matt Black coating reference A/B and texture sweep

Loaded the Hem RAL 9005 fine-texture powder-coat reference (`1023×682`) and Cedar & Moss matte-black sample (`1500×1500`) into separate shared-condition A/B comparisons. Both used owner-start material, shared G1 renderer, 30 mm disc/sphere, Neutral finish-match studio, exposure `.92`, and yaw/pitch `35°/24°`; browser/shader errors were `0`. Hem is useful for fine powder texture; Cedar & Moss is useful for broad tone and sample shape. They are third-party digital comparators, not WINC physical samples.

An unsaved Lab sweep found micro-roughness `.05` barely changes normal appearance and `.20` creates directional streaks with the current linear brush. Grain `.10/.25` adds some normal-view texture, but Macro exposes the existing regular groove pattern. Turning brushing Off in View B makes the black model too dark to assess at Macro under shared studio lighting. No profile was saved or owner recipe changed. Matt Black remains a near-complete digital candidate pending owner review. See Master Plan §25.434 and the fixed-condition screenshots at `/Users/a1234/.codex/visualizations/2026/12/12/winc-matt-black-powdercoat-comparison/`.

**Next:** audit the other eight current disc/sphere image pairs for matching conditions and owner-start state, then present only Brushed Nickel and Matt Black for owner review. Continue reference-backed Lab work for the other finishes without hardcoding finish corrections.

### 2026-12-12 — Per-finish parallel review and ten-recipe render smoke

Separate finish-focused review chats covered the eight active finishes (Gold, Bright Nickel, Gunmetal, Rose Gold, Antique Brass, Antique Copper, Antique Silver and Pearl Nickel), reusing prior screenshots and rejected-test evidence. They made no code, recipe, profile, catalog, or database changes. All eight remain ACTIVE/PARTIAL; only Brushed Nickel and Matt Black remain near-complete digital candidates pending owner review. Key next constraints: separate linear/radial and gloss/brushed comparators; do not repeat equivalent failed tone/roughness/oxide grids; confirm aged-brass reference suitability before another patina field design; do not enable Pearl response without multi-angle evidence. The references represent the owner’s digital appearance standard, not physical WINC specimens.

The current actual Lab smoke runner rendered all ten recipes on disc and sphere and Pearl Nickel at three view angles, with zero browser errors. The 23 viewport screenshots are at `/Users/a1234/.codex/visualizations/2026/12/12/winc-ten-finish-final/`. This is renderer/view-response evidence, not ten-finish visual acceptance. Full detail and next actions: Master Plan §25.435.

### 2026-12-12 — Shiny Light Gold face-on digital comparison

The actual Lab loaded Zephra's `900×900` face-on PVD brushed-gold image and compared it beside the owner-start Shiny Light Gold recipe on the same 30 mm disc and neutral studio (`.92` exposure). An unsaved View B used micro-roughness `.04`, linear brush direction `90°`, and two reflectance tints (`#FFF7EB`, `#FFF0D8`); View A remained byte-for-byte at owner start, F0 and all other values were held fixed, and browser/shader errors were `0`. Both candidate renders show warmer gold and linear grain than the olive/muted start; the subtler tint looks closer to the pale champagne comparator. The prior macro evidence still shows loss of groove detail, so no profile was saved and the finish remains ACTIVE/PARTIAL. Captures: `/Users/a1234/.codex/visualizations/2026/12/12/winc-gold-zephra-owner-lab-review/`; see Master Plan §25.436. Zephra is a third-party digital comparator, not a WINC physical sample.

### 2026-12-12 — Antique Silver Vervloet reference rejected for curated Lab use

Verified Vervloet's product/process description and loaded its `2001×3000` Aged Silver image in the actual Lab. It depicts a narrow, formed metal component with strong longitudinal brushing, dark green-gray background, and a warm/dark cast rather than an isolated flat swatch. A/B both retained the identical Antique Silver owner recipe on a 30 mm disc under Neutral studio; image attribution/disclaimer passed and browser/shader errors were `0`. This can support qualitative brush-direction context, but it cannot establish the flat-face tone, patina distribution, or reflectance target. It was not added to `calibrationReferences.ts`; no recipe or profile changed. Keep the existing A&H/EKB references. See Master Plan §25.437 and `/Users/a1234/.codex/visualizations/2026/12/12/winc-antique-silver-vervloet-reference-check/`.

### 2026-12-12 — Arlowe Antique Brass full-resolution alternate

The Lab loaded Arlowe's `1200×1200` Antique Brass arch swatch (the page's theme thumbnail was only `200×200`). The isolated actual preview shows a dark warm-brown tone and vertical grain, but little distinct patina distribution; keep it as a selectable supplementary tone/grain comparison, not an oxidation target. The A&H primary remains selected. The candidate smoke rechecked Rutland, Casson, Arlowe and EKB with expected natural dimensions, attribution and context, zero browser errors; reference tests pass `26/26`, TypeScript and production build pass (existing stale Browserslist, ambiguous Tailwind utility and large-chunk warnings). The owner start and saved profile are unchanged. See Master Plan §25.438 and the two dated evidence folders.


### 2026-12-12 — Antique Brass fine-mottle reference check

The Chroma Sparks Mottled Brass 1500×1500 image is now available as a supplementary Lab comparator; A&H remains the Antique Brass primary. The actual Lab loaded the selected alternate and displayed its source/context; the current broad cream/olive cloud pattern is substantially coarser and paler than the reference's warm fine mottling. Kingston Krafts' 100×100 product icon was excluded as too small for surface evaluation. No owner recipe or per-finish profile changed. Five curated alternate references passed the browser smoke with expected dimensions/attribution and zero browser errors. Focused test calibration-references.test.mjs passes 26/26; TypeScript and production build pass. See Master Plan §25.439. Antique Brass remains ACTIVE/PARTIAL; next work is a shared, Lab-editable morphology control hypothesis, not a hardcoded finish adjustment.

### 2026-12-12 — Antique Brass candidate retested against fine-mottle comparator

Actual Lab A/B comparison used the unchanged Antique Brass owner start in View A and the generic Medium mottling preset in View B against Chroma Sparks' 1500×1500 image. Balanced studio, exposure, camera, F0, Age coverage, and metal roughness were fixed; the changed fields were patina detail, morphology, morphology scale, and boundary softness. The disc changed 52,399 pixels; sphere rendering used product-local volume mapping; browser/shader errors were zero. Visual review rejects the candidate: the surface remains pale and diffusely cloudy versus the reference's warm, fine gold/brown mottling. No profile was saved. See Master Plan §25.440 and runner scripts/e2e-local/calibrate/antique-brass-chroma-morphology-check.mjs.


### 2026-12-12 — Shared reaction-diffusion patina experiment rejected

A deterministic periodic reaction-diffusion candidate was tested unsaved in the actual Lab across Antique Brass, Antique Copper, and Antique Silver on a 30 mm disc and volume-mapped sphere. All six A/B previews compiled with zero browser/shader errors and visibly changed; changed-pixel counts were Brass 49,636/64,718, Copper 46,811/62,555, Silver 50,327/60,059 (disc/sphere). It produced separated rounded/squared spots across all finishes and was visually unlike their selected digital references, especially the Copper target's soft connected mottling. No profile or owner recipe was changed. The experimental code and runner were removed; the A/B evidence is retained at /Users/a1234/.codex/visualizations/2026/12/12/winc-reaction-diffusion-patina-review/. See Master Plan §25.441.

### 2026-12-12 — Antique Copper full-resolution target analysis and Lab contrast check

Analyzed the native 1024×980 Metal Offcuts image in memory, masking the sample interior and fitting a quadratic L* illumination field. Interior median CIELAB was L* 34.14/a* 14.86/b* 17.85; detrended L* residual standard deviation was 2.681. Residual half-correlation distance was 6–8% of sample diameter and 1/e distance 7–11%; these remain image-space descriptors, not physical millimetres or measured oxide coverage. The actual Lab A/B test found oxide blend .18 removes too much variation; a composite Tone −.50 / tint #9A9088 / oxide #563321 / blend .30 candidate stayed too dark and too smooth. Reset Recipe, cleared A/B baseline and reloaded; no profile was saved. The image supports low-contrast connected variation, but broad photographed illumination cannot safely be assigned to patina. No new noise family is warranted after the rejected spot/island/cloud experiments. Antique Copper remains ACTIVE/PARTIAL. See Master Plan §25.442.

### 2026-12-12 — Antique Copper body tone and oxidation isolated

Ran a fresh isolated-browser A/B on the 30 mm disc, Neutral finish-match studio, environment strength 1, exposure .92, with the owner start held in View A and the 1024×980 Metal Offcuts comparator loaded. Tone −1 alone changed the face mean from sRGB 249/208/193 to 205/156/138, but remained too pale/pink; oxidation off left the base at 250/209/194, confirming the body mismatch is independent from patina. Oxide blend 1 alone raised luminance deviation from 7.33 to 17.04 and produced excessively dark cloud patches. Base tint #9A9088 alone produced 183/139/119, warmer and darker yet still too bright versus the online dark-brown appearance. The 30-pixel sample statistics, changed-pixel counts, and maximum channel deltas for each isolated trial are recorded in Master Plan §25.443. Five browser captures are in `/Users/a1234/.codex/visualizations/2026/12/12/winc-antique-copper-isolation/`; reference load, A-baseline preservation, recipe binding, and browser/shader error assertions passed with 0 errors. The temporary runner was removed. This isolated test context was reset after the comparison. A later bounded check applied the already-tested body-colour candidate in the user's normal Lab: base tint `#9A9088`, Tone `−.75`, with owner F0 and other inputs unchanged. The validated local per-finish profile autosaved and survived reload. It is closer in normal disc body colour, but the oxide patches remain too broad; the candidate shows regular grooves at Macro and repeated striations on the sphere. It remains ACTIVE/PARTIAL, not accepted. See Master Plan §25.443.

Source tracing confirms the shared compiler converts the Lab tint from sRGB to linear, multiplies it once by the separate conductor F0, applies the OKLab tone shift, and supplies the effective value to the renderer; no duplicate chart-colour attenuation was found. Do not tune to photographed illumination, change exposure to mask the calculation, or repeat another tone/tint or patch-field grid. The next useful check is the persisted candidate's oxidation edge/scale at normal and macro views, while tracking curved-surface striation as a separate renderer qualification gap. Online images remain digital appearance comparators, not physical WINC sample validation.

### 2026-12-12 — Antique Copper oxidation edge breakup A/B

On the saved local colour candidate (`#9A9088`, Tone `−.75`), ran a fixed-condition comparison on the 30 mm circular disc: Neutral finish-match studio, environment reflection strength `1`, exposure `.92`, default camera, and the same digital reference. View A used edge breakup `0`; View B used `.5`, with recipe inspection confirming `patinaBoundaryRoughness` was the only changed material field. Normal and Macro 8× screenshots were captured at `/Users/a1234/.codex/visualizations/2026/12/12/winc-antique-copper-edge-control/antique-copper-edge-breakup-0p5-{normal,macro}.jpg`; aligned viewport crops are also retained there. Comparing the A/B crops in the captured JPEGs, normal view had `438/50,400` pixels above an 8-level channel difference threshold (maximum channel delta `21`, mean absolute channel delta `.90`); Macro had `27,927/50,400` above threshold (maximum `56`, mean absolute delta `9.96`). These are compressed screenshot comparisons, not raw framebuffer measurements. The normal effect is visually slight; Macro remains dominated by the same regular diagonal grooves in both previews, and the control did not produce the target's soft connected low-contrast patina. Reject `.5` as a useful Copper improvement and do not run another edge-breakup sweep.

Macro mode exit restored the exact saved camera position, target and zoom. The Lab was returned to the existing persisted colour candidate with edge breakup `0`, Simple controls, A/B off, and the temporary A baseline cleared; reload was not required and no trial parameter was retained. Antique Copper stays ACTIVE/PARTIAL; digital online appearance only, not physical WINC sample match. The next bounded finish check is a no-tuning Antique Brass disc-versus-raised-Shank-Button geometry comparison under matched conditions to separate relief and lighting from surface patina; see Master Plan §25.443.

### 2026-12-12 — Current public product paging recheck

Re-ran `node scripts/e2e-local/calibrate/live-public-product-pagination.mjs` against the current local preview and configured public data source. The actual public listing returned 60 products in pages of `24/24/12`, with 60 unique product paths, no duplicates, Next disabled on the final page, and zero browser page errors. This is read-only evidence for the current public catalogue path; it does not cover the authenticated Admin or private brand-library queries, which have separate mocked evidence.

The finish-specific read-only reviews reused existing Lab captures and logged evidence for all ten owner recipes. Gunmetal's saved `Tone .55` / oxidation `0` / micro-roughness `.05` candidate remains a digital candidate, with disc-to-sphere and reflection limitations; Matt Black's dielectric owner recipe remains unchanged and the Hem/Cedar & Moss references remain separate coating comparators. Gold, Nickel, Silver, Pearl, Copper and Brass remain governed by the reference-specific limitations and rejected-trial boundaries in Master Plan §§25.432–.443. No source, finish recipe, profile, catalogue record, or database row changed during this recheck. Online images are digital appearance comparators, not WINC physical samples.

### 2026-12-12 — Antique Brass supplementary reference loaded in the Lab

Added Willow & Stone's “Distressed Antique Brass” sample square as a selectable supplementary comparator; the A&H Brushed Antique Brass image remains the owner-selected primary. The source page identifies this variant and describes 50×50 mm four-hole finish squares made at a UK foundry ([source](https://www.willowandstone.co.uk/products/sample-finish-swatches)). The reference is limited to qualitative dark olive-brown patina scale and fine distressed texture: its geometry, process, substrate, light and capture differ from WINC and A&H, so it is not a replacement target or WINC sample. The actual Lab loaded the 1000×1000 image, showed the source attribution and non-WINC disclaimer, and produced zero browser/shader errors. Focused reference tests pass 27/27. No recipe, profile, official finish identity or catalogue data changed. Screenshots: `/Users/a1234/.codex/visualizations/2026/12/12/winc-antique-brass-willowstone-reference/`.

### 2026-12-12 — Rose Gold radial mode checked against both selected and radial comparators

Ran a fresh isolated actual-Lab A/B at 1440×900 with a 30 mm disc, Neutral studio, exposure `.92` and shared camera. View A kept the Rose Gold owner recipe; View B changed only `brushMode` to `radial`. The Ma Salle primary (`1805×1805`) and Radomonte supplemental (`393×393`) references loaded with attribution and limitation text. Macro A/B pose synchronization passed; browser/shader errors were zero. Radial mode was not clearly distinguishable at normal scale, and the off-centre macro candidate remained smoother than the Radomonte radial face while A showed linear marks. The candidate was not saved/promoted. Rose Gold remains ACTIVE/PARTIAL; do not rerun the rejected anisotropy/pitch/DPR sweeps or increase physical groove size. Evidence: `/Users/a1234/.codex/visualizations/2026/12/12/winc-rose-gold-fixed-primary-vs-supplementary/`.

### 2026-12-12 — Bright Nickel preview-light sensitivity diagnostic

Repeated the diagnostic in an isolated Chromium/SwiftShader Lab context with persisted owner data untouched. Fiona McDonald's 2500×2500 primary image, 30 mm rounded plate, camera yaw/pitch 35°/24°, Neutral studio exposure `.92` and environment strength `1` were held constant. View A was owner Tone `0`, roughness `.12`, anisotropy `.10`; View B used the existing unsaved Lab candidate `.35/.20/.20`, with identical F0 `[.66,.609,.526]`. Adding the same preview-only Studio + directional light (elevation 56°, intensity 350) and rotating azimuth from `0°` to `180°` moved the broad reflection visibly across both plates. Candidate B remained pale/warm and its face/rim response differed from the photo; this proves light sensitivity, not a material root cause or acceptance. Recipe, camera, geometry and reference assertions passed; browser/shader errors `0`. The isolated browser context was discarded without saving a profile. Evidence: `/Users/a1234/.codex/visualizations/2026/12/12/winc-bright-nickel-direction-diagnostic/`.

### 2026-12-12 — Antique Brass confirmed-scale product geometry checked

Read the active public catalogue records and loaded MO06 and MO09 in the actual Lab using their confirmed scale metadata only. MO06's default variant is `22.65 × 16.67 mm`; MO09's is `34.09 × 25.10 mm`, with model scale factor `1` and the matching default reference variant selected. Both actual product previews loaded under the unchanged Antique Brass owner recipe and A&H primary reference, Neutral studio, exposure `.92`, environment strength `1`, yaw/pitch `35°/24°`; browser/shader errors were zero. Visual inspection shows both models are open/looped with small segmented surfaces and little continuous face area, so they cannot clarify whether the disc cloud follows raised relief. MO09's attempted disc/product camera-distance match was unreliable (the final measured distances were `57.00` vs `50.11 mm`); those images are not a controlled A/B. No model scale, product record, recipe or profile changed. Evidence: `/Users/a1234/.codex/visualizations/2026/12/12/winc-antique-brass-geometry-diagnostic/`; the JSON records scale and camera measurements. Continue to withhold the owner 20 mm Shank Button from physical comparison until its 20 mm datum and axis are verified.

After these checks, focused suites `calibration-tone`, `calibration-oxidation-look`, `winc-recipes`, and `calibration-references` passed `40/40`; documentation/source `git diff --check` passed. The production build remains green from the preceding checkpoint.

### 2026-12-12 — Focused Material & Finish Lab regression run

Re-ran the four directly relevant suites after the current reference and finish-check work: `node --test scripts/e2e-local/unit/calibration-tone.test.mjs scripts/e2e-local/unit/calibration-oxidation-look.test.mjs scripts/e2e-local/unit/winc-recipes.test.mjs scripts/e2e-local/unit/calibration-references.test.mjs`. Result: `40/40` passed, including all ten owner recipe identities, owner-start separation, Lab-only tone choices, oxidation controls/profile validation and curated reference attribution. `git diff --check` passed for both canonical plan documents. No application source or recipe changes were included in this run.

### 2026-12-12 — Connected patina Lab experiment

Added a deterministic connected Fourier oxidation experiment to the existing shared material compiler, with Lab-bound wavelength/coverage controls and texture cleanup. Rejected the spotted first variant; the softer cloud variant remains experimental. Actual browser A/B checks covered Antique Brass, Antique Silver and Antique Copper; shader errors `0`. Brass/Silver edge-band trials lack the selected reference's raised rings; Copper remains too pale/pink against its online target. No owner recipe or saved profile changed. Evidence: `/Users/a1234/.codex/visualizations/2026/12/12/winc-oxidation-tuning-round/`. Focused tests `59/59`, TypeScript, production build and `git diff --check` passed. Build retains existing stale caniuse-lite, Tailwind arbitrary utility, and bundle-size warnings. Continue each finish as a separately evidenced review track, using the shared adjustable Lab controls; digital image comparison is not physical WINC sample validation. Do not mark Material & Finish Lab complete.

### 2026-12-12 — Pearl Nickel manufacturer-reference interpretation

Checked Croft's selected Pearl Nickel product page against its official finish guide. Croft describes PRL as matte nickel plating over brass with a dull appearance and a hint of yellow pearls; this supports subtle warm nickel, not strong angle-dependent iridescence. Updated the Lab reference note and added a focused regression test; reference suite passed `28/28`. Kept the owner baseline `pearlAmount: 0`; no recipe/profile or selected reference changed. The selected product photo remains a one-angle, non-isolated digital comparator. Reuse prior Lab warm/cool and view-angle evidence in §§25.354/.358; don't repeat it. See Master Plan §25.451 for the condition for further Pearl Nickel work.

### 2026-12-12 — Pearl Nickel reference note shown in live Lab

Updated the focused browser verifier for the revised Croft interpretation, asserted the note is visible after scrolling the Lab stage, and ran it against local preview `:4185`. Croft's `1033×1033` image loaded; source attribution and note checks passed; page errors `0`. `calibration-references.test.mjs` passed `28/28`; TypeScript and `git diff --check` passed. Captures: `/Users/a1234/.codex/visualizations/2026/12/12/winc-pearl-nickel-reference-note/`. No recipe/profile changes. See Master Plan §25.452.

### 2026-12-13 — Rose Gold radial-brush lighting and off-center macro diagnostic

Added a reproducible four-azimuth Lab comparison; A/B recipes were asserted identical except brush mode and cameras stayed synchronized. Under 30 mm disc, elevation `56°`, light intensity `350`, exposure `.92`, and fixed camera, linear-vs-radial differences varied from `1,282` to `14,663` pixels across azimuths. Centered 8× macro hides radial detail at the center, while panning to a valid `9.00 mm` face radius visibly resolves it; exit restores the exact camera. Browser/shader errors `0`; `material-g1.test.mjs` `11/11`; no profile or recipe saved. Evidence: `/Users/a1234/.codex/visualizations/2026/12/13/winc-rose-gold-radial-light-sweep/`. Keep Rose Gold partial because full-size grain remains too subtle; do not exaggerate physical groove values. See Master Plan §25.453.
### 2026-12-13 — Public and brand-library product pagination recheck

Current public product listing passed again at `http://127.0.0.1:4185`: 60 records, pages `24/24/12`, all detail paths unique, final Next disabled, browser errors `0`. The authenticated brand-library UI passed against a deterministic 45-row mock: `20/20/5`, all unique, no browser errors or writes. Admin Products remains covered by the isolated 1,105-row pagination test documented in Master Plan §25.380. These checks qualify UI/query pagination behavior only; mocked brand membership is not hosted RLS evidence. The Lab work rules in `AGENTS.md` now explicitly require each finish tuning to be a working, renderer-bound, profile-backed Lab control. See Master Plan §25.454.

The owner sequenced a Material & Finish Lab UI revamp after all ten finishes complete digital appearance tuning and verification. Target the current clutter and excessive explanatory text; preserve working simple/advanced controls, actual renderer bindings, profile persistence/reset, and concise source/limitation disclosure. See Master Plan §25.454.

The selected online image for each of the ten finishes is the owner's visual acceptance standard; no separate physical WINC sample is required. Preserve factual source attribution and do not misidentify a third-party source as WINC-manufactured. Finish work must compare the Lab result directly with that selected image and should not remain blocked waiting for physical samples.

### 2026-12-13 — Shiny Light Gold inspection-light diagnostic

Held the owner recipe, 30 mm disc, camera, exposure, environment, light elevation and intensity fixed; swept shared light azimuth `0/90/180/270°`. Preview response changes strongly at `180°`, but the angled, olive/shadowed Atomic reference cannot isolate face colour or texture. No owner values/profile changed; zero browser/shader errors. Keep the finish partial and require a comparable face-on public target before further material tuning. See Master Plan §25.455 and `/Users/a1234/.codex/visualizations/2026/12/13/winc-gold-light-direction-review/`.

### 2026-12-13 — Ten-recipe Lab tone/profile/history smoke check

All ten recipes passed the current Lab smoke flow: selection, simple tone changes, standard reset, advanced tone persistence by finish, Undo/Redo, owner-start recipe reset, and selected-finish reload. Browser errors `0`; ephemeral browser context only. This is representative tone/profile coverage, not a parameter-by-parameter shader binding or ten-finish visual acceptance. Master Plan §25.456.

### 2026-12-13 — Antique Copper sphere groove-depth isolation

With owner F0, anisotropy, linear brushing, pitch, roughness, oxide and lighting fixed, changing the actual Lab groove-depth control from `.05 mm` to `0` removed the repeated diagonal relief on the sphere; the remaining directional response was smooth. The `0.05 mm` to `0` A/B changed `76,580/94,180` macro pixels above threshold `6`; no profile persisted, zero browser/shader errors. A single `.025 mm` midpoint check is queued; no owner recipe change is justified yet. Master Plan §25.457.

### 2026-12-13 — Bright Nickel repeat boundary

Review found no new source-supported BRDF hypothesis after the existing Nickel tone/tint/roughness/anisotropy, environment and directional-light checks. Avoid another scan; the next productive step is a better face-on neutral-lit online Nickel comparator or a genuinely new shared-engine hypothesis. The current photographed hardware comparator leaves face/bevel geometry and lighting confounded. Master Plan §25.458.

Reference search found DND's page-54 PVN Bright Nickel circular sample and Lamberts' plated aluminium plaque description, but neither is a verified clean direct image target in the Lab yet. VP Finish's direct `1700×650` image is a dark, high-contrast close-up and was rejected for full-face comparison. Keep current primary and owner recipe; no replacement image was selected. Sources and limits: Master Plan §25.458.

### 2026-12-13 — Antique Brass raised-face product check

Compared the owner recipe on a 30 mm disc and confirmed-scale 15 mm Metal Shank Button with raised concentric rings. The oxide field crosses the face rather than visibly following the rings; framing was normalized but absolute camera distance differed. Zero browser errors, no profile change. This is a rendering observation, not proof that oxide must follow relief. Master Plan §25.459.

### 2026-12-13 — Antique Copper groove-depth midpoint

With all recipe inputs fixed except actual Lab groove depth, `.025 mm` reduced but did not eliminate regular diagonal grooves at Macro compared with `.05 mm`; the online reference remains softer and more connected. Reject this midpoint as a sufficient match and do not save it. Browser/shader errors `0`. Master Plan §25.460.

### 2026-12-13 — Antique Silver reference quality

EKB/A&H remains the best verified flat-face online acceptance reference. A possible Nanz raised-ring comparison was blank and could not be visually verified; do not add it or repeat prior parameter sweeps. Master Plan §25.461.

### 2026-12-13 — Pearl Nickel alternate reference

The new RSKING image is 241×239 px and appears nearly flat cream beige with little surface/reflection information; reject it. Croft remains the best visual source, with Chem-Tec's written finish description supporting only the broad warm/light-grey matte-satin character. No recipe or reference registry changed. Master Plan §25.464.

### 2026-12-13 — Bright Nickel alternate reference

La Habra's attributed `442×589` bright nickel photo confirms high-gloss plated nickel but shows a reflective cylindrical product, not a neutral swatch. Keep Fiona McDonald as primary; do not add La Habra as a face-tone target. Master Plan §25.465.

### 2026-12-13 — Oxidation look support boundary on curved products

The Oxidation look selector is intentionally hidden on volume-mapped product geometry because the current compiler forces a uniform patina mask and excludes edge-mask parameters there. A new actual-Lab check confirmed the 15 mm product loads but the selector is absent. Do not expose an inert control. Generic product-local edge-aged oxidation would require schema, renderer, support registry, UI, and profile tests together. Master Plan §25.462.

### 2026-12-13 — Gunmetal sphere/macro candidate

The existing unsaved Tone `.55`, oxidation `0`, micro-roughness `.05` candidate renders distinctly on the product-local sphere (0 browser/shader errors). Macro exposes regular horizontal projected grooves; do not save/promote or treat as accepted. Evidence and pixel counts are in Master Plan §25.463.

### 2026-12-13 — G1 Lab control audit checkpoint

Repaired the test-only fixture selection and preview-condition reset in `g1.mjs`; kept the `>1,000` threshold. The actual CYC-0031 Legacy/G1 comparison and same-canvas Shared/Editor parity passed. The complete actual-browser control check passed: 23 Lab parameters/offsets changed rendered pixels, fixed-light brush rotation changed 76,212 pixels, subpixel circular grooves converged to zero-depth rendering, and physical pitch measured 0.79/0.80 mm at 30/60 mm widths. Reset matched the initial neutral studio render; browser/shader errors 0. Screenshots: `/Users/a1234/.codex/visualizations/2026/12/13/winc-g1-controls-recheck/`. This validates the G1 renderer controls, not all ten finish appearances. Master Plan §25.466.

### 2026-12-13 — Brushed Nickel Lab candidate replay

Rechecked the persisted Brushed Nickel candidate in the actual Material & Finish Lab against the selected Cisal online image. The Lab profile retained Tone `−0.40`, tint `#A0A8B0`, roughness `.32`, anisotropy `.75`, linear brushing, micro-roughness `.05`, and continuous oxidation blend after route reload. Under matched disc/studio/exposure settings, the candidate looked closer in broad silver tone and linear-brush character than the owner start, but rim lighting, geometry and source capture remain confounded. Keep Brushed Nickel ACTIVE/PARTIAL; this was a direct digital visual comparison, not a calibrated image measurement or WINC physical sample verification. No app source or persistent catalogue data changed. The Material & Finish Lab UI simplification remains sequenced after all ten finishes have their digital tuning and verification complete. See Master Plan §25.467.

### 2026-12-13 — Rose Gold grain-strength Lab diagnostic

Tested the shared Lab `Grain strength` control at `0`, `.02`, `.05`, and `.08` on the radial-brushed 30 mm disc under matched Neutral studio/exposure/camera with Ma Salle selected. The first two adjustments were nearly invisible at normal scale; `.08` made the 8× Macro view grainy without matching the reference's smoother radial lines. Restored and reloaded the existing profile (grain `0`, radial brush retained); cleared temporary A/B and camera modes. Keep Rose Gold ACTIVE/PARTIAL; no candidate or renderer change was retained. See Master Plan §25.468.

### 2026-12-13 — Matt Black texture-combination diagnostic

In the actual Lab, tested one unsaved combination: brush Off, grain `.15`, micro-roughness `.05`, against the owner start using the 30 mm disc, shared neutral studio, exposure `.92`, default camera and selected Watermark target (Hem's RAL 9005 fine-texture coating was supplemental only). The focused A/B view did not show a sufficiently clear improvement; reject and do not save. Restored/reloaded the owner-start values, cleared the temporary baseline and exited A/B/focus. No source or profile changed. Matt Black remains ACTIVE/PARTIAL; no screenshot or pixel metrics were retained. See Master Plan §25.469.

### 2026-12-13 — Shiny Light Gold incremental Lab A/B

Compared the existing Tone `−.35` profile against an unsaved increment of tint `#FFF7EB`, linear brush direction `90°`, and micro-roughness `.04` in the real Lab. The 30 mm disc, neutral studio, environment `1`, exposure `.92`, and camera were fixed. Atomic PVD remained the owner-selected target; Zephra was viewed only as a supplemental face-on tone/grain comparator. The incremental warm shift was modest and not demonstrably closer to the shadowed Atomic target. Reverted and reloaded the exact prior profile (`Tone −.35`, white tint, direction `0°`, micro-roughness `0`), restored the Atomic primary reference, and cleared temporary A/B/focus. No screenshot or pixel metric was retained. Keep Shiny Light Gold ACTIVE/PARTIAL; no candidate saved. See Master Plan §25.470.

### 2026-12-13 — Copper, Brass, Gunmetal no-repeat audit

Read-only review found no justified new adjustment using existing Lab controls: Copper's oxide/tone/texture/groove trials are exhausted; Brass's cloud, relief, edge, and spot candidates failed; Gunmetal's existing tone/oxide/microtexture candidate remains curved-geometry limited. Preserve profiles and owner inputs. New aging work requires a generic shared-renderer mechanism and Lab-bound validated controls; do not rerun rejected grids. See Master Plan §25.471.

### 2026-12-13 — Bright Nickel, Pearl Nickel and Antique Silver reference audit

Keep the current Fiona McDonald Bright Nickel, Croft 6410 Pearl Nickel, and A&H Antique Silver images as their primary online appearance targets. Lamberts Bright Nickel is mirror-reflective; the DND sample could not be visually verified. Croft 5100 Pearl Nickel is a verified direct-image supplement but its reeded geometry dominates; Frank Allart is contextual and lacks a direct Lab image. EKB Antique Silver can supplement broad face/brushing only; other candidates are ring/brand-heavy or blocked. No registry, profile, recipe or source change. These audits do not accept any finish. Master Plan §25.472.

### 2026-12-13 — Live public product pagination recheck

Current local public catalogue: 60 products across pages `24/24/12`, 60 unique detail paths, zero duplicates, Next disabled on the last page, and zero browser page errors. This is the public Products list only. Existing script: `scripts/e2e-local/calibrate/live-public-product-pagination.mjs`. Master Plan §25.473.

### 2026-12-13 — Domain-warped oxidation candidate rejected

Tested a generic Lab-selectable domain-warped connected field against the owner starts and online references for Antique Brass, Copper and Silver on matched 30 mm discs. The candidate preserved conductor F0 and oxide coverage, changed 40,099/29,093/44,650 pixels, and compiled on Copper sphere/macro with zero browser/shader errors. Visual comparison still showed unwanted large clouds, pale Copper, and reference geometry confounds; no finish improved enough to retain the algorithm. No profile or owner value changed. The temporary source implementation and runner were removed. Evidence: `/Users/a1234/.codex/visualizations/2026/12/13/winc-domain-warped-patina/`; Master Plan §25.474.

### 2026-12-13 — Brushed Nickel Cisal-primary comparison

Actual Lab A/B replay loaded the owner-selected Cisal Nickel image and compared owner-start with the Lab-bound candidate under a shared 30 mm disc, Neutral studio, environment `1`, exposure `.92` and synchronized camera. Candidate: Tone `−.40`, tint `#A0A8B0`, roughness `.32`, anisotropy `.75`, linear brushing `180°`, micro-roughness `.05`; Nickel F0 unchanged. It was visibly closer in cool silver tone and brushing but remains darker/stronger at the bevel than the photo; `50,014` changed pixels confirm only a material effect, not visual acceptance. Browser/shader errors `0`; no profile persisted. Status remains ACTIVE/PARTIAL. Evidence and runner: `/Users/a1234/.codex/visualizations/2026/12/13/winc-brushed-nickel-cisal-candidate/`; `scripts/e2e-local/calibrate/winc-brushed-nickel-cisal-candidate-check.mjs`. Master Plan §25.475.

### 2026-12-13 — Pearl Nickel optical-reference review

New source review confirms Croft PRL as matte nickel on brass with a dull finish and subtle yellow pearl; Chem-Tec likewise describes light grey, semi-gloss/matte nickel that reduces reflection. Neither supports strong angular hue shift. Scolmore's warm-grey blank-plate finish has a different stainless-steel substrate/process context; Ferretto places Nikel Perla under painted finishes; neither is a better qualified target. Keep Croft primary and owner `pearlAmount: 0`; reuse existing Lab angle/tint/microtexture tests. Pearl remains ACTIVE/PARTIAL pending a better appearance result and owner review. Sources and qualification limits are in Master Plan §25.476.

### 2026-12-13 — Matt Black actual-product geometry check

The actual Lab rendered MO06 at confirmed `22.65 mm` scale and MO09 at `34.09 mm` under one shared Neutral studio/exposure `.92`; the Watermark primary image loaded at `608×597`. Owner recipe and dielectric classification stayed unchanged, no browser profile persisted, and browser/shader errors were `0`. Both models render, but appear nearly black and their geometry makes finish matching hard to judge. This is product-scale/render-path qualification, not finish acceptance. Evidence and runner: `/Users/a1234/.codex/visualizations/2026/12/13/winc-matt-black-product-qualification/`, `scripts/e2e-local/calibrate/matt-black-confirmed-product-qualification.mjs`. Master Plan §25.477.

### 2026-12-13 — Antique Brass tone/profile and oxidation interaction check

With A&H selected and fixed 30 mm disc/studio/exposure, owner-start vs Lab Tone `−.80` changed `54,868` pixels and visibly moved broad tone closer to the sample; clouds remained. Holding `−.80` and WINC inputs fixed, `Medium mottling` changed `52,175` pixels but produced an overly busy cloudy veil against the smooth/brushed face and was rejected. No profile was persisted or live user Lab page changed; browser/shader errors `0`. Keep `−.80` only as an unaccepted tone candidate, preserve the user's current profile, and do not repeat this oxidation preset. Evidence, metrics, and scripts are in Master Plan §25.478.

### 2026-12-13 — Antique Brass warm tint follow-up

On the 30 mm disc with A&H selected, compared the Lab edge-aged/Tone `−.80` candidate using white tint versus `#FFF3DF`; only tint changed. WINC F0, R/A/Age, oxide coverage, edge mask/width, lighting and camera stayed fixed. The warm tint made the body closer to the reference's warm brass than the olive white-tint view, but remains too smooth and geometry-confounded. `54,867` changed pixels; browser/shader errors `0`. No profile saved. Qualify the candidate on a confirmed-scale product before considering per-finish persistence; Master Plan §25.479.

### 2026-12-13 — Antique Brass product-volume Tone/tint qualification

Ran a fresh actual-Lab A/B against scale-confirmed FST-SHK-002 (14.996 mm) with saved owner-start A and Lab Tone −0.80 / Reflectance tint #FFF3DF in B. Shared volume renderer applied both controls while preserving conductor F0 `[.91,.778,.423]` and oxide coverage `.65`; planar-only Oxidation look stayed hidden and the product used the supported uniform oxidation mask. The render changed 55,105 pixels (max channel delta 209; mean absolute channel delta 43.7244), baseline restore passed, and browser/shader errors were 0. The candidate reads darker and warmer, closer in broad body tone to the A&H digital comparator, but product relief/lettering and uncontrolled reference lighting prevent a match claim. The edge-aged planar oxidation pattern is not supported on volume geometry and was not promoted. No persistent profile was written. Evidence: `/Users/a1234/.codex/visualizations/2026/12/13/winc-antique-brass-volume-tint-qualification/`; runner: `scripts/e2e-local/calibrate/antique-brass-ah-volume-tint-qualification.mjs`. Antique Brass remains ACTIVE/PARTIAL.

### 2026-12-13 — Antique Brass connected-field volume check

Compared the organic patch field with the generic connected narrow-band field on scale-confirmed FST-SHK-002 using the actual Lab A/B flow. Tone `−0.80`, tint `#FFF3DF`, F0 `[.91,.778,.423]`, oxide coverage `.65`, lighting, camera, exposure and product were held constant. Only two oxidation keys changed. The volume renderer compiled, changed 42,036 pixels (max delta 64; mean absolute channel delta 9.8329), and reported 0 page/shader errors. Visual review rejected B: its additional broad cloudy pattern does not approach the selected A&H image's formed ring/brushing structure. No profile was saved. Evidence: `/Users/a1234/.codex/visualizations/2026/12/13/winc-antique-brass-connected-volume/`; runner: `scripts/e2e-local/calibrate/antique-brass-connected-oxidation-volume-check.mjs`. Antique Brass remains ACTIVE/PARTIAL.

### 2026-12-13 — Antique Brass Lab reflectance tint profile saved

Promoted the supported broad-tone candidate via the actual Material & Finish Lab profile: changed only Antique Brass reflectance tint to `#FFF3DF`, keeping the already-saved Tone `−0.80`, F0, identity and oxide recipe intact. Verified Undo restores white tint, Redo restores warm tint, and route reload retains `#FFF3DF` with an exact active canvas frame and no browser error logs. Reset recipe remains available. This is a partial online-image-guided digital tuning candidate, not a completed appearance match; oxide morphology remains open. No source/catalogue/schema changes.

### 2026-12-13 — Admin Products pagination recheck

Ran the mocked Admin Products scenario in an isolated local Supabase stack. All 1,105 fixture rows loaded in bounded 500-row API ranges; the table paged through 23 pages (50 rows each, 5 final rows), retained current-page selection after navigation, and searched the last product successfully. Browser console errors: 0. This is deterministic mocked data, not a production inventory count. Page 23 screenshot shows the `Next` control has a disabled DOM state but still looks active; track that styling for product-list usability. Evidence: `/Users/a1234/.codex/visualizations/2026/12/13/winc-admin-products-pagination-recheck/`. Removed the temporary runner copy and stopped/deleted the isolated test stack.

### 2026-12-13 — Admin Products pagination endpoint affordance

Changed disabled Previous/Next endpoint controls in `src/pages/admin/AdminProducts.tsx` to the ghost variant while keeping active navigation outlined. In the isolated mocked Admin Products flow, the disabled Next computed style differs from active Previous, and the final-page capture visibly shows the disabled treatment. The complete 1,105-row / 23-page API, selection and search scenario passed with zero console errors on E2E port `8101`; targeted ESLint and `git diff --check` passed. Test evidence: `/Users/a1234/.codex/visualizations/2026/12/13/winc-admin-products-pagination-disabled-style-assert/`. The API data was mocked; this does not qualify production inventory or RLS.

### 2026-12-13 — Material Lab product selector and Brushed Nickel fixture

The local Lab selector now exposes 24 public, scale-confirmed products, including Shank Button, MO06 and MO09. Public product pagination returned 60 unique paths across three pages with no duplicate or browser errors. A fresh actual-Lab cylinder fixture check confirmed axial linear brushing changes 107,615 normal-view pixels and 342,146 8× macro pixels, with zero page/shader errors. This is a renderer-binding fixture check, not a Brushed Nickel product match; Brushed Nickel remains partial. Full evidence and limitations are in Master Plan §25.485. The Material Lab's clutter-reduction redesign remains scheduled after all ten finish tuning/review gates.

### 2026-12-13 — Brushed Nickel Cisal candidate on product volume

Replayed the Lab-editable candidate against the Cisal image on the scale-confirmed FST-SHK-002 product using shared Neutral studio, environment, exposure and camera. The 600×600 digital target loaded; the actual volume-mapped model rendered with the unchanged nickel conductor F0 and candidate Lab controls. A/B changed 49,808 viewport pixels with zero page or shader errors. The candidate moved the body from warm cream toward cool silver-grey, closer in broad tone, but product geometry, engraving and photographed target prevent appearance acceptance. No persistent profile or product data changed. Brushed Nickel remains partial; details/evidence are in Master Plan §25.486. UI revamp stays gated on completion of all ten finishes.

In the existing owner in-app Lab tab, Brushed Nickel loaded its pre-existing browser profile at Tone −0.40, Reflectance tint #A0A8B0, roughness .32 and oxidation .05, with the Cisal source still selected. This turn did not alter the profile. A separate isolated product macro check reported camera zoom 8 and captured a cropped surface close-up; an earlier screenshot taken before waiting for camera application was discarded as invalid. Finish status stays partial pending visual closeness review.

### 2026-12-13 — Near-complete candidate PDF refreshed

Updated the existing `Downloads/WINC-Material-Finish-Lab-Latest-Review.pdf` in place, replacing the stale two-candidate report with a two-page Brushed Nickel-only review. Matt Black was removed because subsequent Lab evidence rejected its candidate combination (§25.469). The new pages show the 30 mm disc A/B and confirmed-scale FST-SHK-002 A/B with the Cisal digital target, candidate values, measured renderer differences, and explicit limitations. Rendered and visually inspected both PDF pages; `pdfinfo` confirms two landscape A4 pages. Brushed Nickel remains near-complete, not complete; other finishes and the post-ten-finish UI redesign remain outstanding.

### 2026-12-13 — Shiny Light Gold LOUEI comparison

Reviewed LOUEI's PVD Champagne Gold swatch as a supplementary online comparator; its guide labels champagne neutral-warm/satin and says screen colours are indicative. Kept Atomic PVD as primary. In the actual Lab, owner-start A versus Tone `−0.35` B on the 30 mm disc showed B too dark/olive; reject it. Then tint-only B `#FFF7EB` produced a small warm change while preserving F0 and all other material inputs, but did not close the broad appearance gap. Replayed tint-only on confirmed-scale FST-SHK-002 through `volume` mapping: two isolated runs changed 59,851 and 59,633 pixels at RGB-sum threshold `>6`, max channel deltas 54 and 55, with zero browser/shader errors and A baseline preserved. No profile persisted. Gold remains ACTIVE/PARTIAL. Repeatable check: `scripts/e2e-local/calibrate/shiny-light-gold-louei-reference-ab.mjs`; evidence and limitations: Master Plan §25.488 and `/Users/a1234/.codex/visualizations/2026/12/13/winc-gold-louei-reference-ab/`. Lab UI redesign remains gated on all ten finish tuning/verification gates.

### 2026-12-13 — Bright Nickel polished-nickel comparator review

Verified Joseph Giles' sample page labels the isolated disc **Polished Nickel**, with a warm bright mirror nickel plate over polished brass; keep it supplementary to Fiona McDonald's selected Bright Nickel image. The actual Lab A/B of owner-start vs existing unsaved Tone `.35` / roughness `.20` / anisotropy `.20` candidate changed 53,894 pixels (RGB-sum threshold `>6`, max channel delta 103), with F0 unchanged and zero page/shader errors. It reads closer to the Polished Nickel comparator, not evidence of a Bright Nickel match. No profile saved. Bright Nickel remains partial; Master Plan §25.489.

### 2026-12-13 — Gunmetal product-volume A/B completed

Completed the existing candidate comparison in an isolated actual-Lab browser session on confirmed-scale FST-SHK-002 (`14.99597 mm`, `volume` mapping), with the owner-selected PVD Technologies image and identical Neutral studio, environment `1`, exposure `.92`, and synchronized A/B camera. Owner recipe A (Tone `0`, oxidation `.05`, micro-roughness `0`) versus candidate B (Tone `.55`, oxidation `0`, micro-roughness `.05`) preserved F0 `[.1105,.1105,.1105]`; the shared renderer changed 54,865 pixels (RGB-sum threshold `>6`, maximum channel delta `150`, mean absolute delta `22.7821`), with zero page/shader errors. Visual review found the candidate too bright and steel-like versus the selected dark brushed digital reference, so it was rejected and not persisted. Restoring A returned B exactly to the owner recipe; no user profile, model or catalogue record changed. Evidence: `/Users/a1234/.codex/visualizations/2026/12/13/winc-gunmetal-product-volume-rerun/`; full limits in Master Plan §25.490. Gunmetal remains ACTIVE/PARTIAL. The Lab UI redesign stays gated until all ten finishes are tuned and verified.

### 2026-12-13 — Antique Silver Lab brush-direction alignment

Compared the existing 80° Ring direction with 90° on the actual Lab disc, using the supplementary EKB MTL-202-AS image whose visible face grain is nearly vertical. Only brush angle changed; the same 30 mm disc, Neutral studio, environment `1`, exposure `.92`, camera and renderer were held. The renderer changed 39,979 pixels (threshold `>3`, max delta `195`, mean absolute delta `6.5755`); macro capture shows 90° aligned more closely with the reference grain. The actual browser's saved Silver Lab profile now retains 90° across reload while preserving its existing tone `−.50`, tint `#D9D9D9`, roughness `.30`, anisotropy `.40`, F0 and oxidation settings. No source recipe or catalogue data changed. This is a local grain-direction refinement only; Antique Silver remains partial because normal-scale oxidation morphology and broad match are unresolved. Evidence and exact conditions: Master Plan §25.491 and `/Users/a1234/.codex/visualizations/2026/12/13/winc-antique-silver-brush-angle/`.
