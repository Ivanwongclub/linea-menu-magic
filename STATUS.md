# 2026-12-24 · P16 release candidate and P17 plan

Application checkpoint ee6b0fb0. Target origin/main and Hostinger wincyc1 only. Verify the SQL rehearsal, original and design inventory, private routes, linked catalogue and worker before declaring live. Keep the client AWS environment separate.

- Local P16 checks covered 78 models in three formats. Blender retained face counts for all Pro GLB and OBJ exports. STL files retained all triangles, but Blender imported fewer on 52. Investigate before promising topology preservation.
- P17.1 Wait for the saved revision before enquiry submission. Verify retry and double-click handling.
- P17.2 Show precise old and new values for changed size, finish, part, logo and text. Preserve the existing confirmed order when requoting.
- P17.3 Archive immutable approved exports with access checks and recovery tests after a renderer or asset change. Current exports reconstruct a locked recipe.
- P17.4 Evaluate 3MF and printability checks. P17.5 Verify 3DM with licensed Rhino. No STEP or engineering-solid guarantee.
- Keep P3.3 as the last pre-production gate. Include concurrent sessions, large models, private resource isolation and recovery. Retest future CMS uploads, original precision and all ten Lab finishes. Obtain factory drawings, production limits and prohibited processing areas before manufacturing approval.

## Historical milestones

# P21.1–21.4 · Multi-face layout options and fit sizes

Local dev on ceca6fa8. Hold merge, push, deployment and P3.3. No changes to geometry, finish recipes or private sources.

- Layout → Arrange layers searches the permitted six principal faces for one visible unpinned text and logo pair. Compare up to three face combinations, favour horizontal text and upright logos or request the existing logo angle. Inspect the proposed faces before applying. Suggest larger size uses the first successful sampled size, not a guaranteed minimum or stocked SKU. Resized proposals recheck the masks and footprints and commit size plus layout together. Other layer sets retain the existing solver.
- P20 CSV baseline and P21 geometric replay on 78 full display models. WINC, square logo, 31 mm for #029 and 24 mm otherwise. Preview margin 0.5 mm and minimum type 1 mm. Initial front only 40/78 in both versions. Joint search at original size 61/78 (21 of 38 recovered). Another 16 at larger sample sizes, #025 unresolved. 67 models had multiple proposals. 73 first proposals were upright for both. Check angled text on #007, #011, #030 and #031. Not factory approval or 78 visual inspections.
- Guest Chrome with local display assets and simulated empty CMS responses on P20 and P21. #072 24 mm back, #015 48 mm top with detail zoom, #029 31 mm upright logo 1.36 mm vs previous 2.51 mm at 22.5 degrees. Follow up on orientation/scale trade-offs and #025. 92 focused tests incl. unseen geometry and permission checks, app/node TypeScript and production build passed. External WINC-P21.html, WINC-P21-compare.png, WINC-P21-78.csv and incremental patch. No live writes.

# P20.1–20.4 · Initial placement and resize

Local dev only, based on c5993698. No merge, push or deployment. P3.3 stays deferred.

- Typed text and new logos wait for placement data. Keep valid positions, reserve visible neighbours on the same face, respect the selected part, masks and pinned groups. Refine the size search and try two rows for a straight label if necessary. Product size commits on blur, Enter or a step. Recompute clearance in mm before applying the whole resize or retain the original size. Large part lists support filtering. Drafts without manual versions now show saved status.
- Offline replay of 78 public display models, original display precision, preview rules (0.5 mm margin, 1 mm minimum), front, WINC then square SVG footprint at 24 mm except #029 at 31 mm. Reconstructed baseline using the original centre suggestion and smart logo search. Initial non-overlapping pair 8/78 → 40/78. New text 49, logo 54. Of the 40 pairs, 33 passed at 80% size. The others (036, 047, 050, 053, 060, 067, 077) need another layout or size. This is a constrained geometry check, not 78 visual or factory approvals. No per-product code, source geometry or finish edits.
- Local Chrome guest, intercepted catalogue and empty CMS responses. #029 alone and after WINC the logo fits at 2.51 mm (previous manual 0.78). Text at 1 mm still needs stroke review. 24.8 mm gives angled two-row type and a 1.77 mm logo. 12 mm refused from 31. Part #2200 searchable. Practice pull reflows at 12 mm. Review orientation before sign-off. Member and sales evidence in the client report is from P19. No new live mailbox or CMS publication tests.
- 89 focused unit tests including unseen hollow geometry, TypeScript app/node, touched source ESLint and production build passed. Handoff outside Git: WINC-P20-client.pdf, WINC-P20.html (interactive screenshot walkthrough), WINC-P20-compare.png, WINC-P20-78.csv, incremental patch. Next: approved-side alternatives for 38 front failures and orientation-aware readability review. Retain P19 production checks.

# P19.1–19.4 · Customer acceptance review

Local audit of dev 92c397c2 only. No application edits, merge, push or deployment. P3.3 remains deferred.

- Chrome with isolated Supabase and separate guest, authenticated designer and sales sessions. Sign-in fixtures bypassed the login UI. 85 focused unit checks and deployment SQL regression passed. The scratch replay omitted the unsupported legacy storage-admin grant, while the SQL test used the repository migration. P18 upload and template results are earlier evidence. No new 1,000-item trial.
- At #029, 31 mm, Rose Gold, WINC initially landed in the opening and was hidden. Auto fit reduced 3.72 mm lettering to 1.00 mm (stroke 0.165 mm). The SVG fitted at 0.78 mm. Both persisted across reload and reopening, but the logo was barely legible at full view. Structure showed 18 groups and 2,200 source parts. Selected 447 together and part 9 individually. Export Pro downloaded a 10,322,360 byte GLB with 2,205 meshes. Guest export requested sign-in. No external viewer retest.
- Exercised all three practice shapes plus #001 (test centre exclusion published locally and enforced), #050 and #058. Shrinking a practice pull from 24 to 12 mm hid the old lettering until another Auto fit. Tested outlined SVG, oversized SVG rejection and PNG intake. JPEG and the customer's rejected file remain unverified.
- Contact received, assigned and answered with private notes isolated. A saved design RFQ captured two layers. Two quote cycles, revision, acceptance and close verified. Local SMTP sink received four sales and three member notices. No external messages or production access.
- P0 before launch: verify target installation, mailbox and scheduler, contacts, sales permissions, guest links and sign-off policy. Before manufacturing approval obtain three reference IDs, sizes, type and stroke minima, edge and hole clearances and process/face permissions. P1: placement on creation and resize, readability, logo feedback, distinguish autosave from version count, measure representative bulk throughput. P2: searchable part targeting and validated series terminology.
- External handoff WINC-P19.html and WINC-P19-overview.png. Interactive report covers ten questions plus export with 50 screenshot steps. No raw model or test fixtures in Git.

# P18.1–18.4 · CMS batch structure review and operator guide

Local dev only. Hold merge, push and deployment. Leave P3.3 for pre-release.

- Products → Structure Manager → Batch review checks visible search results by scope. Unique compatible templates can be applied after confirmation. Alerts and Needs review separate file issues from missing or ambiguous templates. Selection and scan results are session-only. Rescan after edits. The batch RPC rejects existing revisions, deleted templates and changed release visibility. Applying structures does not publish private uploads.
- Local Chrome and isolated Supabase: four OBJ uploads, three scaled/reordered 80-part panels matched and one 60-part panel needed review. Verified re-scan protection, ten approval thumbnails, local publication of A2 only, guest readback and 20-part selection. Ran worker conversion directly with local operator storage and queue SQL as converter. Excluded the legacy storage-admin grant in the test copy. This did not exercise the production worker daemon or its service credentials.
- The single panel template did not cover any of the 78 catalogue models. Separate synthetic reversed-template tests decoded all 228 chunks (21,758 parts and 27,558,797 faces). 71 writes matched guest readback. Header discrepancies 032, 033, 039, 062, 064 and 072 plus point layers 008 were blocked. Duplicate candidates on 029 correctly required manual selection. These counts do not estimate real series coverage.
- Nine-page Traditional Chinese operator PDF, interactive demo, comparison and CSV are external deliverables. No artwork or test data committed.

# P17.4–17.6 · Template recommendations, box selection and revision history

Local dev only. Hold merge, push and deployment. Leave P3.3 for pre-release.

- CMS Products → Structure Manager checks category, part count and geometry for series suggestions. Preview and apply explicitly. Box select uses projected centres at all depths, Shift adds, Isolate restricts selection. Drag selected parts to a group or use the destination menu.
- Operator-only history starts when the migration is installed. Each superseded saved layout is archived transactionally. Restore loads a draft and saving creates a new revision. Automatic layouts are recalculated. No reconstruction of previously discarded revisions.
- Local automated checks on 78 display models covered reversed profiles, synthetic rectangle selection, repartition (rename for singletons), SQL archive, restore and anonymous readback. Chrome component tests used a local API fixture with PostgreSQL for saves and history. #029 moved 431 parts and restored 18 groups, 2,200 ids. A synthetic 80-part private release matched one of two candidate profiles and merged 20 parts before restoration. No live uploads or writes.

# P17.1–17.3 · Structure suggestions, thumbnails and series templates

Local dev only. Hold merge, push and deployment. Leave P3.3 for pre-release.

- CMS Products → Structure Manager suggests bilingual position and shape labels when first opening an unsaved layout. Review Suggest names before replacing saved labels. CMS and Editor group lists draw thumbnails from display geometry.
- Artwork operators can save a named series and preview a match on a compatible model of the same category and part count. Confirm the draft before saving. Only names and membership transfer. Re-tessellation, changed orientation and ambiguous geometry may need manual grouping.
- Automated local checks covered 78 models, 21,758 indices and 27,558,797 triangles. All passed drawing commands, bilingual label validation, template round trip, reversed membership and anonymous layout readback. Chrome checks covered #029 (18 groups, first selection 447 of 2,200) and two new 80-piece CMS uploads with 1.25× scale and reversed order, local worker invoked directly, incompatible template blocked, private draft and local publication verified. No production writes.

# P17 · CMS Structure Manager

Local dev only. Hold merge, push and deployment. Leave P3.3 for pre-release.

- CMS Products → Structure Manager. Existing artwork operators can select converted or published models, rotate and pick in 3D, rename, split and move pieces, merge whole groups, undo, save or reset to automatic. Use customer-facing names only. Private releases remain restricted until publication. A replacement model has a separate key and requires its own review.
- Structure is computed on opening a converted model. Eligible dense models use parent groups or position, preserving material and processing boundaries. A small or fragmented model defaults to individual parts until someone saves a layout. These are navigation groups, not verified factory assemblies. CMS labels apply to the corresponding source indices, which remain unchanged. Customized materials and individually scoped processing areas can subdivide a named group in the editor.
- Editor Layers → Parts → All layers, clear search, select a group or Expand → select a part → Group. While active the editor refreshes the structure every 30 seconds and on return to the tab. No model reload is required. Existing selection is preserved.
- Local verification used all 78 catalogue entries, 228 chunks, 27,558,797 triangles and 21,758 source indices. 27 automatic group layouts and 51 raw lists. Tested writes, anonymous readback, partition integrity and reset for every model. Browser checks covered #029 (18 groups, split to 19, merge, rename, select 447, expand, reset) and a new CMS-uploaded 80-part OBJ (4 groups, private save, local review, publish and 20-part selection). Used the converter function with local operator storage access and SQL job calls. The isolated Supabase replay skipped the unsupported legacy storage-admin grant. The deployment SQL harness includes the original grant. No production writes.

# P16.5 · Sales follow-up and quotation preview

Local dev only. Hold merge, push and deployment. P3.3 remains a pre-release task.

- Open CMS Enquiries. Queue counts cover all matching cases after search, Mine and status filters. Queues can overlap. Next follow-up is sorted earliest first. The visible staff list refreshes every minute while idle. Refresh the selected detail when its version changes.
- Hong Kong calendar dates. A new enquiry, customer message or revision request is due the next day. A reply clears the task. An issued quote is due three days before expiry or on issue if later. Only the assigned salesperson may schedule or complete reminders. A later qualifying event starts the next cycle. Accepted, declined and closed cases leave the reminder queues. Expired is an independent signal. No reminder emails or automatic validity changes.
- Both portals can preview the issued quote. Print / Save PDF uses an isolated A4 print frame. Disable browser headers and footers. Drafts are labelled. This uses browser printing, with no server archive or automated attachment.
- Local Chrome verified expired vs due, reminder completion, customer privacy, printable customer and staff copies, acceptance and removal from reminders. Checked 70 bilingual lines over three A4 pages. SQL harness checks 35-case pagination and denial of stale or unauthorized actions. The local Supabase replay omitted the same unsupported legacy storage-admin grant as P16. Production SQL remains intact. Confirm follow-up policy and business identity before launch.

# P15.1–15.4 · Designer controls and client review

Local dev only. Hold merge, push and deployment. Keep P3.3 and production concurrency testing for the pre-release pass. Preserve original geometry and private sources, the ten approved Lab finishes and existing production safeguards. All paths must continue to work for new CMS models without SKU-specific code.

- Artwork marquee selects visible, valid text and Logo layer centres projected into the rectangle, including the back. Shift adds. Keep part marquee separate. On one face, corner handles resize and the upper knob rotates around the group centre. Shift snaps rotation to 15 degrees. Keep the same safety, overlap, pinned-layer and undo checks. Drag guides now measure nearest aligned gaps. Click a face in Design overview to inspect its enlarged footprint without editing the recipe.
- #029 local reproduction at 31 mm, 04 Rose Gold. New lettering in the central opening fails the mask. Show the warning and Auto fit even when the side panel is open. Search at the chosen size, reserve already valid layers and request confirmation before changing processing faces. Tested WINC with an SVG file input. Layout clearance is a trial, subject to factory confirmation.
- #029 contains 2,200 geometry layers from 18 parent groups. Structure views retain source indices, split different authored looks and part-specific rules and allow raw expansion. The first group selected 447 indices. Position labels are navigation aids. No assertion of factory component identities.

## Client follow-up in priority order

1. P0 / P16 implemented locally. The earlier Contact form acknowledged without persistence. Do not assume any earlier submission was received. Until the client installs this release and tests the mailbox, ask affected customers to resubmit through a confirmed channel.
2. Customer workflow — Contact or a product quote link, or My designs → Request quote for an owned saved draft. Track through My enquiries or bookmark the guest receipt. A guest link acts as a bearer credential, including quotation decisions. A reference number alone grants no access. Guest notices are portal-only. The snapshot freezes the recipe, not linked model binaries.
3. CMS — Enquiries → Assign → Private note or Reply to customer. On quote requests enter terms, validity (Hong Kong), lead days, currency and price. Save draft → Approve quote → Issue quote. Publication is in the portal. Buyers may request a revision, decline, accept or print. An authorized approver may approve their own sales draft. Confirm if independent sign-off is required. Acceptance records intent without creating an order or collecting payment.
4. Local Chrome + isolated Supabase tested a failed send and retry, guest conversation, owned design fixture, 1,500 pieces at HKD 3.20 revised to 3.00, acceptance and close. Verified isolation, printed second quote only, and 7 loopback notifications after forced failure. The disposable stack omitted one legacy storage-admin grant unsupported by local Supabase. The deployment SQL harness exercised the original migration. No customer credentials or external mail used. Before launch confirm recipients, privileges, guest policy, abuse controls, retention and delivery on the target host. Keep P3.3 deferred.
5. Signed-in drafts use designs and autosave. Reopen under /designer-studio/designs. Manual versions are excluded for artwork options. Verify persistence after logout/login on the actual client installation. Keep the outstanding factory questions about reference SKUs, dimension drawings, minimum type/strokes, hole/edge clearances and permitted faces/parts.

## Verification

78/78 local Chrome guest designs, 27,558,797 triangles. Seeded two Chinese glyphs plus SVG and cycled one Finish per artwork. 59 at 24 mm, 19 at 28–96 mm. Marquee, larger face preview and unsafe translation rejection passed. For 56 same-face sets, rotation accepted at least one tested step for all 56, scaling for 55. #077 rejected the six scale factors (0.9, 1.1, 0.99, 1.01, 0.999, 1.001). All 22 mixed-face sets refused group transforms. Verified undo on accepted changes. New synthetic two-chunk perforated model via mocked CMS responses passed. #049 pointer tests showed 2.29 mm clearance, 91% resize and 8° rotation. App and Node type checks, build and 607 unit tests passed. Edited TS lint has five existing warnings. No live account or AWS writes.

# P14.1–14.4 · Artwork alignment and face overview

Local dev only. P3.3 stays deferred to pre-release. Geometry, Lab recipes, original file access, export and factory rules are unchanged.

- Double-click lettering or its move handle to edit with the existing IME input. Drag by the move handle. Centre, peer edges and equal spacing use projected glyph and Logo bounds. Hold Alt to bypass snap.
- Select multiple branding layers on one face to align, distribute (3+), resize, move or nudge. Validate every member against the current face, part, processing rules and other artwork before changing the recipe. A drag is one undo step. Cross-face sets stay on their assigned faces.
- Design overview shows visible artwork footprints on six faces plus any used slopes. Clicking a thumbnail only changes the camera. Smart Layout proposals have their own preview.
- Local Chrome guest run with verified display chunks and seeded text and SVG. All 78 rendered two glyphs and one Logo with the original triangle counts (27,558,797 total), cycling one approved Finish per design. 59 at 24 mm and 19 at 28–96 mm. All rejected an out-of-bounds group move. 56 same-face sets moved and undid. 22 cross-face sets rejected combined moves. One synthetic two-chunk perforated tag also passed via mocked CMS catalogue and storage responses. No live upload or factory sign-off.
- #049 mouse checks covered direct glyph editing, snapping, Alt, group scale, alignment, drag, undo and preview changes. Local TypeScript app and node checks, build and 604 unit tests passed. ESLint on edited TS files reported five existing warnings.

# P13.1–13.4 · Designer workspace and multi-face workflow

Local dev only. P3.3 remains deferred to pre-release. No change to source geometry, approved Lab recipes, CMS access or processing thresholds.

- Use the shared geometry-based home pose for catalogue and CMS designs, even with surface-fitted lettering on a side. Reset returns to the overview. Explicit processing views and zoom remain available. Preserve the orbit or inspected face across dock changes. In the previous version the first fitted inscription could make a broad part look like a line, notably #015, #018–022 and #063.
- When one text or Logo layer is selected, show Layout, Style and Product on desktop. Phone Properties has Layout and Style with product settings available under Layers. Keep panels mounted while switching. The depth editor wraps at narrow widths.
- Focus mode temporarily hides site navigation and side panels. F toggles, Escape exits, and a separate button restores the panels in focus mode. Keep export, undo where available, and the safety strip. Do not change the user's stored workspace.
- Show the assigned face and visible artwork counts. Previewing another face leaves the recipe unchanged. Return to the layer or run Smart Layout or Auto fit after verifying the operation and part. Confirmed preview, return and successful back placement on #049. A synthetic two-chunk perforated plate entered through a mocked CMS response. Verified front-only permissions disabled five alternatives.
- Local Chrome guest checks used public display chunks with verified digests and local trial recipes. P12 member screenshots and P13 guest captures differ in viewport and sample ink. The offline demo uses four full-precision display meshes, the shared ten finishes and separate lighting. It is for internal viewing and does not publish or save. Production accounts and publication were not exercised.
- 78/78 Editor checks for home direction, original face count (27,558,797 total), trial size, two glyphs and one Logo. 59 at 24 mm and 19 at 28–96 mm. Rechecked #020 against reassembled source layers, #054 after a development reload and reviewed all contact sheets. 601 unit tests passed. The local browser covered guest toggles and mobile layouts. The signed-in workspace regression scenario was extended but not run against a membership backend this round.

# P12.1–12.4 · Artwork inspection and designer workspace

Local dev only. P3.3 remains a pre-release task. No change to the ten Lab profiles, product geometry, visibility rules or processing thresholds.

- Front conforming recesses follow surface depth. Stencil helpers stay out of fill and outline updates. Shadow lift is a reversible canvas inspection aid and never changes export colours. Selecting small artwork frames the actual layer on its processing face. Restore the full view to leave detail mode.
- Printed Logo Smart Layout ranks safe candidates by surrounding depth before falling back at the same size. With 設計 and a diamond, both versions fit 59/78 at 24 mm and the remaining 19 at larger trial sizes up to 96 mm. Only #043, #052 and #072 changed Logo location. Cycles close-ups showed a visibly clearer #043, #052 moved off the existing engraving and the small shift on #072 made little visual difference. The heuristic cannot certify visibility from every angle or replace factory clearance and minimum stroke specifications.
- A compact floating toolbox replaces the full-height rail. Background lives with view controls, Export in the member document bar or guest banner. On a 390 px phone the placement guide sits under Properties instead of covering the work. Missing visible Logo assets block partial exports.
- Tested on local Supabase with a real local account. Created #049, added Chinese recessed lettering and SVG, arranged, saved, changed to 設計師, named and pinned the group, signed in again, checked persistence, simulated private asset failure, recovered, previewed and downloaded. Full GLB had 32 product meshes and seven artwork meshes, group-only had seven artwork meshes. Checked with Blender 4.5.10. Guest export requires login.
- Fresh two-chunk CMS-style geometry exercised the shared loader and placement path. No production sign-in or CMS publication. The isolated local migration omitted a grant to the reserved storage admin role. Confirm background processing separately on the target stack.
- All 78 saved fixtures reopened in Chrome with two glyphs, one Logo and matching product triangle counts (27,558,797 total). Reviewed contact sheets. Thin initial views on #015, #018–022 and #063 still warrant switching to the relevant processing face. Blender review was targeted, not 78 new renders. #076 passed on a longer screenshot wait. Local auth timed out under simultaneous workloads, then passed sequentially. No load-test claim.

# P11.1–11.3 · Blender materials and Designer review

Local dev only. P3.3 deferred. Kept the ten approved Lab recipes, original meshes, visibility, access and processing rules. No catalogue IDs in the production logic.

- Corrected sampling on padded UV islands, preserved directional roughness and strength for glTF, and retained the Lab's residual metal response in oxidised areas. Recreated P10 controls from 797c38db with product coordinates and normals supplied identically to P11. Compared #004 across ten finishes and #048 brushed nickel in front and angled views. Brushed highlights soften, especially on #048. Visual parity depends on viewer lighting and tangent reconstruction.
- Kept the working layer selected on joint placement. Added visible layout groups to Export Manager. Local Chrome test on #004 covered Chinese text, SVG upload, joint placement, grouping, naming, pinning, guest reload and guest download guard. With local simulated membership, previewed the group GLB and downloaded it (3 meshes) and the full GLB (20). Verify real account, cloud save/reopen and CMS publishing separately before release.
- 228 display chunks hash-checked. Exercised the shared store, undo/redo, anonymous draft round trip, group and hidden layer filtering and Export Pro for all 78. A separate two-part 700-triangle synthetic CMS model split across two chunks also passed with rose gold, brushed nickel and antique copper.
- Blender 4.5.10 LTS Cycles rendered all 78, one rotating finish each, plus nine other finishes on #004. Preserved 27,558,797 body triangles across the primary 78. Checked UVs, finish textures, two recessed Chinese glyphs (walls and floors) and one printed SVG. 128 current views including 22 opposite or adjacent logo views. 59/78 fit the preview at 24 mm. The other 19 required 28–96 mm. Preview sizes and masks do not certify production tooling.
- Face winding caused flat printed logos to sit inside some bodies or fall back to a floating position. A separate double-sided probe now samples visible meshes. Re-rendered 21 affected placements with unchanged XY and size. Other flat placements returned identical height, and fitted projections were unchanged. #043 still has very dark ink inside the O. Review low contrast on #003, #009, #029, #039, #049 and #069, and small marks such as #008, #011, #025, #030 and #031 before approval.
- 599 unit tests passed, both TypeScript projects clean, targeted ESLint and production build passed with existing utility and bundle size warnings. Local review files are outside Git.

# P10.1–10.4 · Face previews, placement groups and Blender review

Local dev only. P3.3 deferred. Shared workflow for the catalogue and future CMS uploads. The ten Lab presets, product vertices and factory permission model are unchanged.

- Six projected face thumbnails show glyph/SVG contours and raster logo footprints. Select visible layers to create named layout groups, pin for auto-layout, arrange a single group, ungroup or make a checked copy. A pin protects automatic placement only. Grouping is independent of paint groups. Full visibility and enough space are required to duplicate a set.
- Small-detail notices compare text height or the shortest logo side to the configured lettering scale (1 mm preview fallback). The logo comparison is advisory. Stroke estimates use existing vector measurements. Cross-face checks use sampled bounding boxes with clearance and recess depth. No factory guarantees.
- All 228 display chunks hash-checked. At 24 mm WINC / 設計 / both with 5:4 logos still fit 61 / 65 / 59 of 78. At each first passing size up to 96 mm, 78/78 retained the pinned first pair on relayout. Four two-pair previews triggered a proximity review (002, 003, 026, 057) and 60 had a small detail.
- Fixed incorrect cut coordinates on padded UV triangles and weighted thin triangles near recesses. Blender 4.5.10 LTS imported 87 full GLBs with approved base finishes, 設計 recessed walls and floors and a printed red SVG. Checked original triangle counts, UV, texture nodes and layer structure. One rotating finish per model plus nine further finishes on 004. 59 recessed/print layouts fit 24 mm. Cycles visual samples were 004 (all ten), 015, 016, 048 and 072. Finish appearance depends on lighting. GLB recesses use alpha masks with walls and floors, not production solids.
- 597 unit tests, app/node TypeScript, targeted lint, production build and Chrome isolated panel tests. Verify signed-in CMS publish, complete viewport and saved design round trip in UAT before release.

# P9.4–9.6 · Six-face layout and Export Pro geometry checks

Local dev only. P3.3 stays deferred. No change to approved finishes, product mesh resolution or source permissions.

- The CMS stores face and part grants. An existing non-front raised text grant does not enable logos, printing or recessed text. New uploads and the CMS desk share measureTrial. The additive editor_trials migration exposes text/logo face codes at the configured size. Old records without a new trial require a fresh check to show this badge.
- Joint layout searches visible text and logo layers, retaining the original pair strategy first. The fallback reserves occupied footprints on each face and tries both layer orders. Apply checks permissions and same-face overlap again as one undo step. Resize proposals still require explicit resizing and rechecking. The search is heuristic. It cannot certify cross-face tooling clearance or manufacturing feasibility.
- 78 full display models with exploratory rules, 0.5 mm margin, 1 mm minimum text and 5:4 diamond. At 24 mm WINC went from 45 to 61, 設計 from 48 to 65. Both pairs together fit 59. Allowing larger previews up to 96 mm found solutions for all 78 for each scenario. 015 needs 48 mm on top. 016 uses front text and back logo at 24 mm or two groups at 28 mm. Its single logo is only about 0.61 mm wide. Request factory confirmation before promising legibility.
- Reproduce with scripts/e2e-local/calibrate/artwork-layout-trials.mjs --joint (directory before flag). Blender 4.5.10 LTS imported 78 full GLBs produced in Chrome with BrandingMeshes and Export Pro using a plain physical material and the first successful Chinese pair size. Checked 27,558,797 original triangles by count and world-space bounds of both raised glyphs and the diamond within 0.001 mm after axis/unit conversion. This checks geometry only. Factory tolerances, full finish rendering, recessed/printed exports, and authenticated CMS publication still need separate UAT.
- Local checks include an unseen box, permission denial, hidden layer exclusion, single undo, the actual JointLayout panel in isolation and an ephemeral database migration. The offline demonstration uses real model depth projections and the shared solver.

# P9 · Chinese type and paired text / logo placement

Local dev only. No merge, push or deployment. P3.3 remains for pre-production. No model simplification, material changes or edits to original artwork.

- The editor selects Noto Sans CJK HK on Han text entry. The original OFL font loads on demand. Glyph curves feed shared relief outlines, stroke measurement and footprint checks. Missing glyphs cannot pass pair checks.
- With exactly one visible text layer and one visible logo, try a front pair first. Use a separate authorised face for raised type only if the front pair fails. Resizing requires explicit selection and a new check. Applying both layers is one undo step. New CMS uploads use the shared worker and rule engine. The new editor_trials migration exposes the suggested front-pair preview size.
- Local regression at 24 mm using 78 display meshes and a 5:4 diamond. WINC remained 39 front pairs. Six additional split placements (035, 038, 051, 068, 075, 078) bring the original-size total to 45. Another 31 required larger previews. 設計 yielded 43 front pairs, five split, 28 larger. 015 and 016 still need manual review. Larger previews up to 96 mm are not factory sizes. Sample badges use WINC. Actual uploaded logos and text require fresh checks.
- Reproduce via scripts/e2e-local/calibrate/artwork-layout-trials.mjs with --joint after the display directory. Local checks include 592 unit tests, both TS projects, production build, isolated SQL and a browser demo on saved display projections. Verify authorised CMS uploads and rendered exports on UAT before release.

# CMS artwork processing · P8.1–P8.3

Local dev only. Keep P3.3 for pre-production. No changes to geometry precision, private source access, Lab profiles or Export Pro.

- New uploads use the background worker's shared relief trial. An operator can save face and part rules with a draft trial, then publish the same rule and trial atomically. Existing v1 permissions stay front-only. Side and back views support conforming raised lettering only. Exclusions override all grants.
- The picker reads editor_trials and refreshes on a 30-second interval while active. Unknown results stay searchable. Immutable legacy keys have a measured baseline only when the server confirms no override. A live release supersedes that seed. A pinned archived design can reopen without offering the model in the picker.
- Local checks on 78 display meshes at 24 mm with preview defaults used 228 verified chunks. A fit was found for A on 69, WINC on 64 (48 front, 12 back, 3 left, 1 tilted), WINC DESIGN on 56 and a 5:4 logo on 54. SVG relief, PNG and JPEG print footprints were checked separately. 45 had both independent fits and 39 had a verified front pair. Six require a different text view using the current search (035, 038, 051, 068, 075, 078). The bundled fonts lack 設計. Do not count fallback glyphs. These are previews, not factory approval.
- Reproduce the geometry pass with scripts/e2e-local/calibrate/artwork-layout-trials.mjs and append --audit after the display path. Run node --test scripts/e2e-local/unit/*.test.mjs and bash deploy/server/test-sql.sh. Isolated PostgreSQL covered permissions, publication, withdrawal and existing design access. Browser tests used local adapters and simulated API responses. Before release, apply 20261220100000_editor_trials through the migration plan alongside worker and frontend updates, then verify actual CMS uploads, role visibility and refresh on UAT.

# Export Pro · P7.9–P7.10

Local dev only. P6 Lab recipes and mesh precision remain fixed. No merge, push or deployment. P3.3 remains for pre-production.

- 8/8 local gates passed against 4cf6c658. See docs/export-pro-acceptance.md for evidence and direct comparisons against 9b66e6c3. All 78 GLBs matched. 024 median download start improved 34.1% versus P7.8 and 033 median renderer RSS fell 22 MiB.
- Shared engine changes include word-wise atlas checks, bounded 2K/4K staging, and separate UV and tile widths under high pressure. No catalogue-specific overrides. Unseen CMS-style IDs 901 and 902 passed.
- Before release, verify real CMS publication, permissions and removal, run on target hardware and complete P3.3. No merge, push or deployment.
