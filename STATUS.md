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
