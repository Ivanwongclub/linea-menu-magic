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
migrations, or scenarios. Keep them unplaced and unstarted until their exact
scope and acceptance criteria are provided. After Step 1, the owner must first
choose whether future shares, quotes, versions, and outputs belong to the new
3D design model or the legacy composer; only then can MO06/MO09 be mapped to a
safe sequence.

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
parts are still not inferred from material groups. The next product step is
to confirm MO06/MO09 source units, physical millimetre dimensions, target
variants and product metadata, then wire them through the existing CMS flow.

Step 1 gaps that directly affect these products are the hosted ledger/schema
status for product/model columns and size variants, `product-models` bucket and
object-policy metadata, and safe catalogue-editor/member/outsider runtime role
tests. Edge Function inventory is not a dependency of direct OBJ upload/display
unless image generation is explicitly included. Legacy `design_sessions`
policy drift, design-table cross-column constraints, design-assets and
flipbook-assets rules, and new-editor share/quote/version role tests do not
block basic model onboarding; they remain general Step 1 gaps. No hosted policy
change is recommended from exports alone.

### Exact next action

Obtain the missing MO06/MO09 units/dimensions, target variants and product
metadata first. The fallback-label and rename task is complete; next wire the
products through the existing CMS flow after those owner inputs are confirmed.
Obtain hosted catalogue-editor and outsider role evidence separately if those
role checks are required for production acceptance. Do not start a new feature
or alter schema/policies for this onboarding.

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
3. **Map MO06/MO09 only after the first two gates.** Require a written scope,
   dependency list, acceptance tests, and owner decision before adding either
   to the implementation sequence.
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
- Should versions freeze model bytes (sha256 is currently null in the snapshot builder) before output/export?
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

The layer gradient UI now offers distinct colour endpoints or one base colour with independently interpolated OKLab lightness and saturation. Both can reverse separately and combine with opacity in one undoable apply. Edited layers have no active official `finish_id`; their tint and source finish provenance are stored separately, and the shared renderer retains the source BRDF only when its material family still matches. Selecting an official finish clears provenance. Actual three-layer rendering and focused tests pass. See [Master Plan §25.13](WIN-CYC-MASTER-ENHANCEMENT-PLAN.md#2513-goal-continuation--oklab-tonesaturation-gradients-and-custom-identity--2026-12-04). Full suite/build results are recorded there. Full recipe snapshot pinning and named/signed-in save/reopen are still open; no database/catalogue writes, push or deployment occurred.

### Master Goal continuation — E04 format-matched Editor export checkpoint

The actual Editor now downloads the selected GLB, OBJ+MTL, or STL family and discloses format limitations and units. Local Chromium round trips verified catalogue OBJ+MTL at 15.00 mm and temporary GLB/STL fixtures at 20.00 mm; the GLB local importer applies its metre-to-millimetre scale. Focused tests pass 38/38, with TypeScript, targeted ESLint and build green. The hosted `product_model_formats` read currently returns HTTP 404 from the schema cache; all 23 current catalogue model paths are OBJ. The Editor reports unavailable alternate formats and no hosted schema or data was changed. See [Master Plan §25.24](WIN-CYC-MASTER-ENHANCEMENT-PLAN.md#2524-e04-continuation--formatmatched-editor-download-and-local-roundtrip--20261204) for exact evidence and remaining E04 work. Changes remain local to `dev`, not pushed or deployed.

### Master Goal continuation — signed-in exact layer-gradient version replay

The signed-in Editor E2E flow now applies and saves exact two-layer colour/opacity assignments in `designs.draft_recipe`, creates two named revisions, reloads the first revision with the exact per-layer values, and uses Undo to return to the second. The scenario passed in a new isolated Supabase stack with a unique project ID and ports; it did not reset the existing local Supabase project. See [Master Plan §25.25](WIN-CYC-MASTER-ENHANCEMENT-PLAN.md#2525-e02e03-continuation--signed-in-exact-assignment-version-replay). This qualifies the local migration schema only; hosted policy and immutable product/material revision pinning remain behind A02/A02-B evidence.

### Master Goal continuation — hidden/locked batch exclusion and stale review safety

The signed-in Chromium scenario verifies hidden and colour-locked layers are explicitly excluded from bulk opacity, an all-excluded batch cannot apply, and changing the selected targets closes the old review. The same run reconfirmed named-version exact gradient replay and Undo in a uniquely isolated local Supabase project, with no browser console errors. See [Master Plan §25.26](WIN-CYC-MASTER-ENHANCEMENT-PLAN.md#2526-e02-continuation--hiddenlocked-target-exclusion-and-stale-review-safety--2026-12-04). Hosted RLS and revision pinning remain unverified and gated on A02/A02-B evidence.

The current appearance-field inventory found no additional safe per-layer material scalar to batch: official finish, custom tint/provenance, layer opacity, discrete colour/opacity gradients and compatible part-style copy are already covered. Metalness, roughness, IOR and clearcoat are bundled in the shared official finish compiler and have no independent persisted layer override. The next E02 browser case needs an actual alternate-format row; do not seed catalogue data to simulate one. Continue E03 local replay testing for custom source-material provenance and cleared active CYC identity.

E03 provenance replay now passes in Chromium: custom Pantone 185 C clears active CYC identity, retains source finish provenance, survives named-version reload, and keeps Undo functional. The E2E harness supports unique project IDs and separate ports and validates API/DB endpoints before resetting only the newly isolated test DB. Its four config tests and focused 22-test bulk/gradient suites pass. The original local Supabase stack remains offline after the earlier startup/migration seed error; its state is unverified and was not reset. See Master Plan §25.27 for evidence and the incident record.

### Master Goal continuation — authenticated raster asset to Editor GLB export

Signed-in Chromium verified the actual Editor flow: upload a PNG logo, persist its `design_assets` texture record and design recipe reference, export GLB with an embedded image/PBR texture binding, then export OBJ+MTL with a PNG sidecar and `map_Kd` reference. Imported sample geometry measured 15.00 mm; browser console errors: 0. The scenario used only uniquely isolated local Supabase project `wincyc-e04-objtexture-20261204`, then removed its temporary records/files and stopped the stack. Hosted RLS, durable revision-bound outputs and independent third-party viewer re-import remain unverified; OBJ UV texture transforms and cross-viewer PNG alpha behavior have disclosed limits. See [Master Plan §25.28](WIN-CYC-MASTER-ENHANCEMENT-PLAN.md#2528-e04-continuation--authenticated-raster-asset-to-actual-editor-glb-export--2026-12-04). No push/deployment or production data change.

### Master Goal continuation — selected raster layer and clean-preview Q01 audit

The initial paired screenshots and unresolved placement investigation are recorded historically in [Master Plan §25.29](WIN-CYC-MASTER-ENHANCEMENT-PLAN.md#2529-q01-continuation--selected-raster-layer-and-cleanpreview-visual-audit--2026-12-04). A projected-screen diagnostic confirmed repeated Z translation of shared cached raster `PlaneGeometry` as the cause; the geometry now receives the lift once at cache construction. The same signed-in Editor scenario measured the projected raster center 1.20 CSS px from the product front center after correction (was 235.3 px before), and passed at desktop/mobile with no console errors. The open mobile edit panel still overlaps part of the viewport; clean preview removes it. Full findings/evidence are in [Master Plan §25.30](WIN-CYC-MASTER-ENHANCEMENT-PLAN.md#2530-q01-continuation--raster-cachedgeometry-drift-correction--2026-12-04). The isolated disposable test stack was stopped and removed after verification; no hosted/catalogue changes, push or deployment.

### Master Goal continuation — finish picker, Saved Designs and mobile legibility audit

The existing signed-in `finish-picker.mjs` flow exposed a mismatch between its acceptance and `EditorPanel`: the non-metal colour swatches were in a separate card from the renderer-bound colour controls. The implementation now groups them in the same Finish panel. The viewport quick palette reuses existing colour state and passed the 390×844 browser check with immediate canvas change, no backdrop and no console errors. `appearance-printed.mjs` now confirms selecting a layer leaves dimension labels off; selected identity and the explicit guides toggle remain functional. Ordinary appearance Sheets have no backdrop; Paint Group add/edit remains intentionally modal. The opaque 2 px blue part silhouette applies to selected/hovered model parts, while branding layers use separate transform handles. Compare a thinner, lower-contrast part outline on representative models during the next Q01 visual pass. Details and evidence are in [Master Plan §25.31](WIN-CYC-MASTER-ENHANCEMENT-PLAN.md#2531-q01-continuation--signedin-finish-and-saved-designs-browser-acceptance-material-legibility-audit--2026-12-04) and [§25.32](WIN-CYC-MASTER-ENHANCEMENT-PLAN.md#2532-q01-continuation--mobile-quickcolour-control-and-selectionoverlay-audit--2026-12-04). Testing used unique disposable local Supabase projects; the original local project and all hosted data remain untouched.

The Q01 selected-part outline failure and diagnosis are retained as historical evidence in [Master Plan §25.33](WIN-CYC-MASTER-ENHANCEMENT-PLAN.md#2533-q01-continuation--selectedpart-outline-render-discrepancy--2026-12-05). The bounded screen-space correction now passes its product and curved-dome fixtures; see [Master Plan §25.34](WIN-CYC-MASTER-ENHANCEMENT-PLAN.md#2534-q01-continuation--depthaware-screenspace-part-selection-outline--2026-12-05).

### Master Goal continuation — Q01 depth-aware selection outline — 2026-12-05

Replaced the vertex-normal shell with a Three.js r162 `OutlinePass` target and transparent overlay after the ordinary Editor render. It outlines hovered/single/multi/group part selection, discards screen-space edge fragments classified as hidden by scene depth, and keeps selected material colors stable. The latest task changed the contour to neutral white, 1 px, low strength and no glow. The final isolated Chromium E2E passes on a product OBJ and curved dome; selection persists and there are no browser errors. Desktop model-crop comparison shows low mean channel deltas (Polo 6.04; dome 2.95) and material sample deltas 0–1. At 390×844 the dome contour is only just detectable (max channel delta 3), while the pale Polo product contour is not detected. The owner visual choice remains pending; current recommendation is keep white and use selected-row/panel state as the cue when pale material hides the outline. Frame samples are short desktop-hosted viewport diagnostics, not mobile GPU qualification. `tsc --noEmit`, targeted ESLint, `npm run build` and `git diff --check` pass; the build emits existing stale Browserslist, ambiguous Tailwind utility, and >500 KB chunk warnings. Evidence is under `/Users/a1234/.codex/visualizations/2026/12/05/wincyc-editor-guide-audit/r03-soft-white/`. Details and remaining gaps are in Master Plan §25.34. No production data, remote branch or deployment was changed.
