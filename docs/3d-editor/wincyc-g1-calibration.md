# WIN-CYC G1 material calibration

Open [the development calibration workspace](http://127.0.0.1:4185/designer-studio/calibration/g1). Both views share the physical coupon size, magnification and lighting. **Save A baseline** freezes the current recipe in view A. **Restore A** copies that recipe into the editable view B. The legacy view uses the existing finish renderer with the calibrated antique copper family and an open face without cavity occlusion. The G1 editor view uses the actual `EditorModelScene` preparation and material assignment. The G1 calibration view can be selected alongside it to compare both uses of the compiler.

## Material model

- Recipe schema 1 validates unknown input at the compiler boundary. Standard assignments carry a finish ID and CYC code. Editing creates a custom assignment with optional source preset provenance and its own validated recipe. The workspace holds those values in memory.
- CYC-0031 binds the original copper F0 in linear RGB `[0.955, 0.638, 0.538]` with a neutral `#FFFFFF` reflectance tint. The value encodes as sRGB `#FAD1C2`. The oxide colour uses the provisional chart observation `#23130F`. The existing F0 table, factory measurements and legacy family calibration remain the reference sources.
- sRGB tints and oxide colour decode once. Tone shifts OKLab lightness with chroma reduced at the gamut boundary. Oxidation blends the clean diffuse and specular inputs with a dielectric oxide approximation at F0 `0.04` in linear light. Roughness remains an independent input. OKLab interpolation is available as a utility.
- The compiler uses Three.js r162 `MeshPhysicalMaterial` and its stock GGX lighting. A dedicated millimetre attribute supplies a planar, product-local +X/+Y frame independently of authored UVs. Derivatives reconstruct the frame in view space. Geometry placement and scale come from the editor’s existing preparation.
- The groove slope is the derivative of a sine with amplitude equal to half the peak-to-valley depth. It fades between 0.3 and 0.5 cycles per pixel. Circular slope and anisotropy fade at the centre. In r162 the GGX tangent axis widens with anisotropy. That axis is assigned across the grooves, radially for circular brushing. An analytic direction avoids the r162 anisotropy-map RG unit vector and B strength quantisation.
- Grain and oxidation use separate physical coordinates and channels of one deterministic 128 × 128 RGBA8 data texture (~85 KiB with mips per active seed and WebGL context). Repeat wrapping, linear sampling, trilinear mip filtering and `NoColorSpace` keep the packed channels numeric. The seed cache shares a texture across materials, including same-commit replacements, and releases it after the last material is disposed.
- Brush origin affects grooves and circular direction. Oxide origin moves the oxidation patch field. The edge weighting stays anchored to the coupon extents. The edge weighting is a rectangular, artistic approximation, and grain uses filtered lattice samples. Factory cavity behaviour continues through the legacy AO path.

## Renderer settings and geometry

The fixture uses an asymmetric 30 × 18 mm planar coupon with deliberately swapped and mirrored UV axes. The controls select 15, 30 or 60 mm widths at the same aspect ratio and magnification from 1× to 8×. Both canvases use DPR 1, antialiasing, stencil, sRGB output and Neutral tone mapping at exposure 0.92. The studio uses the editor’s procedural PMREM. The inspection mode uses a point light at adjustable azimuth, a 25 mm orbit radius, a height of 37 mm, a default intensity of 350 and a face-on orthographic camera. The studio camera is at `[7, -9, 55]`. Background is `#242426`. The calibration views use fixed cameras and omit the editor’s contact shadows.

G1 supports separately identified planar front parts with calibrated millimetre scale, +Z-facing normals and a planarity tolerance of 0.001 mm. The editor keeps the legacy path for unsupported parts and combinations involving authored materials, explicit colour overrides, zones or branding layers. The fixture exercises an in-memory source in the existing editor scene. Production designs, catalogue previews and product carousels continue through their existing material paths. The calibration route and its compiler are excluded from the production bundle.

Editable controls cover reflectance tint, oxide colour, tone, metalness, roughness, anisotropy, brush mode, linear groove angle and offset, circular brush origin, pitch, peak-to-valley depth, grain size and strength, oxide coverage and origin, patina spread and distribution, seed, clearcoat and clearcoat roughness. The workspace groups precision controls, hides dependent controls when they lack an active contribution and displays a locally selected reference image. The reference image and saved A baseline are session-only.

## Original G1 verification

- Unit tests cover colour space, gamut mapping, interpolation, schema rejection, assignment provenance, physical surface coordinates, UV preservation, deterministic texture data and cache ownership.
- `scripts/e2e-local/calibrate/g1.mjs` checks rendered pixels in the development workspace. Set `G1_EVIDENCE_DIR` to capture screenshots.
- `scripts/e2e-local/calibrate/g1-legacy-parity.mjs` compares a normal editor route across a pre-G1 Vite server and the working tree. Set `G1_BASELINE_URL` and optionally `G1_BASE_URL`. Both sides use identical intercepted catalogue reads and the bundled OBJ. The harness pins the editor's default orbit before the first frame. The browser never creates or updates a catalogue record.

### Evidence

The browser run uses headless Chromium and SwiftShader. The G1 compiler produced identical pixels in the two G1 views. At 0° and 90°, the measured horizontal/vertical highlight second-moment ratios were 0.566 and 1.766. A 0.8 mm circular pitch measured 0.798 mm at 30 mm coupon width and 0.800 mm at 60 mm. A 0.005 mm circular pitch at 60 mm, even at 0.1 mm peak-to-valley depth, produced the same pixels as zero depth at 1× magnification.

The normal editor legacy fixture also matched the pre-G1 commit `dfdc5949da6ba48eb7253d0c650591896657db8a` pixel for pixel. The unit suite passed 92 tests. TypeScript, targeted ESLint, and the production build passed. The build output was checked for exclusion of the calibration workspace and experimental compiler.

The evidence export includes `01-before-legacy.png`, `02-after-g1-editor.png`, `03-cyc-0031-comparison.png`, `04-shared-editor-parity.png`, the two fixed-light angle captures, and `07-circular-grooves-resolved.png`.

## G1-R1 supplied patch integration

- Applied `G1-R1.patch` after `git apply --check` passed on `dev` at `dfdc5949da6ba48eb7253d0c650591896657db8a`. The resulting `materials/recipe.ts`, `materials/copperFixture.ts`, `materials/compileMaterial.ts`, `MaterialCalibration.tsx` and `material-g1.test.mjs` matched all five supplied replacements byte for byte. The patch was the sole source integration method.
- The full unit suite passed 93 tests, including the five G1 material tests and the new neutral-tint F0 regression. TypeScript and the production build passed. The build still excludes the development calibration workspace and G1 compiler.
- Chromium compiled and rendered the shader through ANGLE Metal on Apple M2 with no shader errors. The controlled before/after captures used the exact exported pre-R1 source, a 30 mm coupon, the same studio camera and PMREM, 568 × 454 drawing buffers, Neutral tone mapping and exposure 0.92. The legacy view matched pixel for pixel. In the central region, the corrected render moved from mean sRGB 64.31 / 27.73 / 3.10 to 157.46 / 113.74 / 98.65. The independent normal-editor legacy parity test also passed.
- A separate Chromium smoke check exercised the supplied UI for baseline save and restore, local image selection and removal, linked slider and numeric input, oxidation, anisotropy, macro zoom, inspection-light azimuth and intensity. At normal magnification the default depth and zero depth produced identical pixels. At 8×, changing depth altered 208,650 pixels in the SwiftShader capture.
- The original `scripts/e2e-local/calibrate/g1.mjs` timed out when it looked for the old numeric control label. Its ambient shader and shared/editor comparison ran before that timeout. The R1 smoke check addressed the new slider markup without changing the supplied sources or the existing test script.

### G1-R1 evidence

Evidence directory `/Users/a1234/.codex/visualizations/2026/12/03/wincyc-g1-r1-SLsNDG`.

| Comparison | Captures |
| --- | --- |
| Controlled studio before and after | `10-controlled-before.png`, `11-controlled-after.png` |
| Legacy and corrected framebuffers | `11-controlled-after-A.png`, `11-controlled-after-B.png` |
| Oxidation 0.2 and zero | `04-oxidation.png` |
| Anisotropy 0.75 and zero | `05-anisotropy.png` |
| Normal and 8× macro | `02-after-B.png`, `06-macro-B.png`, `06-macro-zero-depth-B.png` |
| Inspection azimuth 45° and 225° | `07-light-45-deg-B.png`, `08-light-225-deg-B.png` |
| Workspace with local reference image | `09-complete-workspace.png` |
| Measured results and settings | `controlled-before-after.json`, `after-render-report.json` |

G1-R1 retains fixed cameras and the planar coupon. Curved fixtures, interactive orbit and exposure adjustment are outside the supplied patch. Factory visual acceptance is pending.

## File map

| Area | Files |
| --- | --- |
| Material core | `src/features/editor/lib/materials/{colour,recipe,fieldTexture,surfaceFrame,compileMaterial}.ts` |
| Development fixture | `src/features/editor/lib/materials/copperFixture.ts`, `src/features/editor/pages/MaterialCalibration.tsx`, `src/App.tsx` |
| Editor compatibility | `src/features/editor/components/EditorModel.tsx`, `src/features/editor/lib/finishMaterial.ts` |
| Verification | `scripts/e2e-local/unit/material-g1.test.mjs`, `scripts/e2e-local/calibrate/g1.mjs`, `scripts/e2e-local/calibrate/g1-legacy-parity.mjs` |

Factory visual acceptance remains pending. The reference recipe contains proposed physical parameters and is a candidate for owner review under the fixed studio.

## G1-R3 geometry and reversible editing

**Status: PASS for engineering verification. Owner visual acceptance is pending.** Development baseline `dev` at `dfdc5949da6ba48eb7253d0c650591896657db8a`. The R2 workspace remains the development-only entry point.

- The default disc has a 30 mm diameter. The rounded plate measures 30 × 30 mm. Both are 3 mm thick, with a 0.5 mm bevel, 128 boundary samples, real front and rear caps, and smooth analytic edge normals. The existing physical-millimetre compiler runs on their planar fronts and the original coupon. Bevels, side walls, backs, sphere and Shank Button use the unbrushed compatibility shader with the recipe's compiled reflectance, roughness, metalness and coating. These fallback regions omit mapped oxidation and brushing.
- The Shank Button loads through the existing read-only catalogue and model storage path. It preserves the confirmed scale and original mesh. The current STL's largest rendered extent is approximately 45.96 mm, even though the catalogue label is 20 mm. Curved-surface calibration remains pending.
- A/B shares geometry and a perspective camera pose. Mouse drag and one-finger touch orbit the fixture. Wheel and pinch zoom. **Front view** is the face-on diagnostic. **Reset camera** changes the camera only. **Macro 8×** saves the pre-macro pose and **Exit Macro** restores it exactly. Changing geometry frames the new object. At narrower sizes the preview follows the existing R2 stacked layout.
- Editing history keeps up to 100 prior states for recipe and baseline together. It includes slider gestures, colour changes, preset selection, baseline save/overwrite/restore/clear and recipe reset. Each drag is one entry. Camera, geometry and preview mode are separate. Cmd/Ctrl+Z, Cmd/Ctrl+Shift+Z and Ctrl+Y work outside editable fields.

### Changed files

- Workspace and styling: `src/features/editor/pages/MaterialCalibration.tsx`, `MaterialCalibration.css`.
- Preview implementation: `src/features/editor/pages/CalibrationViewport.tsx`, `calibrationGeometry.ts`, `calibrationCamera.tsx`, `calibrationProduct.ts`, `calibrationHistory.ts`.
- Verification: `scripts/e2e-local/calibrate/g1-r3.mjs`, `scripts/e2e-local/unit/calibration-r3.test.mjs` and this report.

### G1-R3 verification

- 95 unit tests passed. Geometry tests cover dimensions, bevel normals, 128-segment caps and planar mapping eligibility. History tests cover gesture grouping, undo/redo and retention.
- TypeScript and the production build passed. The built assets were checked for exclusion of the development workspace. The standard editor legacy render matched its pre-G1 baseline pixel for pixel.
- Chromium rendered all five fixtures on Apple M2 through ANGLE Metal. Desktop checks covered mouse orbit, wheel zoom, rear surface rendering, exact macro restoration, A/B exit and camera synchronization, recipe retention across geometry and A/B changes, multi-step undo/redo, colour and preset history, baseline overwrite/undo/redo, undo after restore and clear, and independent camera and recipe resets. Mobile checks used a 390 × 844 viewport with one-finger orbit and two-finger pinch.

Evidence directory `/Users/a1234/.codex/visualizations/2026/12/03/wincyc-g1-r3-kzBSFw`. Each fixture has `-front.png` and `-oblique.png` captures. Additional captures cover `disc-rear.png`, `disc-macro.png`, `disc-ab.png` and `disc-mobile-orbit.png`. The per-fixture rendering and interaction results are recorded in `browser-verification.json`.

## G1-R4B-R01 verification

Baseline: `dev` at `dfdc5949da6ba48eb7253d0c650591896657db8a`. Before this correction, all four R4B implementation files matched the supplied archive byte for byte. The patch was already applied.

The schema now returns the shared exact three-channel `RGB` type from the existing tuple validation. Values remain optional, finite and bounded to [0, 1]. The schema preserves the same array representation and serialization. No optics or shader inputs were changed.

The focused material suite passed 8 tests, including channel count, optional serialization, numeric bounds and native IOR/film inputs. All 98 unit tests, the application TypeScript check and the production build passed. The production bundle still excludes the development workspace.

The R4B browser check captured all eight supplied finishes on the disc and sphere with the same studio lighting, camera and exposure. Independent adjustments changed 54,422 pixels for enamel IOR, 15,057 for pearl film thickness, 53,677 for film IOR and 54,258 for pearl response. The test also verified cross-finish editing/reset/undo/redo, baseline identity, custom restoration, and the unsupported-surface disclosure.

R01 reproduced a selector mismatch in the supplied R4B source. With a saved enamel baseline and copper active in View B, View A could display **Legacy renderer** while the viewport rendered enamel through the shared compiler. R02 resolves the mismatch.

### Copper repeatability

The original 18-pixel discrepancy was reproduced between two candidate renders without changing the code, recipe or lighting. At the displayed 884 × 445 buffer size, Chromium/R3F reported different fractional CSS heights around 445.5 px. The projection matrix changed, and WebGL sometimes used a 446 px viewport. The two candidate disc captures with a 446 px viewport differed by 18 pixels at a maximum of 1 channel value. A larger mismatch appeared when comparing 445 px and 446 px viewports. Every unpinned pre-R4B/candidate pair with matching measured projection and viewport was pixel-identical.

The unpinned measurement report records actual projection matrices and viewports as well as every exact pixel count. A separate resize-transition check confirmed that the on-demand framebuffer can still contain pixels from the preceding viewport even after the camera's measured settings update. The controlled harness fixes the test measurement box at whole CSS pixels, verifies an 884 × 445 WebGL viewport with the studio environment installed, and renders the existing scene and measured camera before each read. It keeps the acceptance threshold at zero differences and does not change calibration application CSS, shaders or optical parameters.

Controlled result: 108 cross-version comparisons, with 36 each for the disc, original coupon and sphere, had **0 differing pixels and a maximum channel difference of 0**. All 90 within-version comparisons were also exact. The two archived disc appearances differed by 18 pixels with maximum channel delta 1, and both appearances were reproduced within the same candidate build during unpinned capture. The evidence identifies capture variability around viewport rounding and resize, with no copper shading change under the controlled settings.

The bounded correction and controlled verification passed. Owner visual acceptance remains pending.

Evidence directory `/Users/a1234/.codex/visualizations/2026/12/03/wincyc-g1-r4b-r01-d4pACc`. Includes all sixteen disc/sphere finish captures, nickel inspection light, copper macro, three pearl angles, the enamel/rubber pair, the 1440 × 900 workspace, the View A mismatch and measured JSON reports.

## G1-R4B-R02 verification

**Engineering status: PASS. Owner visual acceptance: PENDING.**

Verified checkout `Ivanwongclub/linea-menu-magic`, branch `dev`, HEAD `dfdc5949da6ba48eb7253d0c650591896657db8a`, aligned with the local `origin/dev` tracking ref. The local calibration route returned HTTP 200 at `http://127.0.0.1:4185/designer-studio/calibration/g1`. Existing uncommitted G1 work was preserved.

`src/features/editor/pages/MaterialCalibration.tsx` derives View A's allowed renderers from its own material assignment, the presence of a saved baseline and the preview geometry. The selector and viewport use the same effective renderer. A saved baseline always uses the shared compiler and shows a locked **G1 calibration renderer** selector. Live copper offers the legacy comparison and retains the prior renderer choice while a baseline temporarily locks the selector. Preset switches leave the saved recipe and factory identity available for restoration.

`scripts/e2e-local/calibrate/g1-r4b.mjs` verifies the selected option, displayed label, selector availability and actual rendered path. Cases cover saved enamel against copper, saved gold against nickel, saved copper against enamel, and live legacy copper against shared copper. The checks compare saved recipes before and after preset switches, verify restored CYC codes, and exercise Undo and Redo for restore and clear.

All 98 unit tests passed. Application TypeScript and the production Vite build passed. The production bundle excludes the development calibration workspace. The build reported a chunk-size advisory. The Chromium check passed with 27 framebuffer captures and no page or WebGL shader errors. All four optics checks passed. The R01 controlled copper results remain applicable because R02 changes renderer selection only. Those 198 comparisons are included as prior evidence and were reused. Material parameters, shaders, geometry, lighting and workspace styling were preserved.

### Visual acceptance package

- `renders/disc/` and `renders/sphere/` contain all eight R01 finish captures under the same studio lighting, camera and exposure. `renders/disc/copper-disc.png` is the normal copper view.
- `renders/inspection/` contains directional nickel, 8× macro copper, and front, oblique and grazing pearl views from R01.
- `workspace/` contains the updated 1440 × 900 workspace, enamel versus rubber, three saved-baseline comparisons and the live legacy copper comparison.
- `verification/` contains the updated report, the R02 browser results and the R01 controlled copper comparison data.

Planar brushing and mapped oxidation apply to the disc front. The sphere, disc bevel, sides and back use the documented unbrushed fallback. Factory appearance remains pending owner review. The next action is to review `WIN-CYC-G1-R4-Visual-Acceptance.zip` and record the visual acceptance decision.

## G1-R5B-R01 controlled surface fixtures

**Technical verification: PASS. Factory visual calibration: PENDING.** The shared compiler and its eight representative recipes feed the development workspace, including the R3 geometry, orbit, macro, reversible editing and A/B baseline controls. The R5 fixture additions remain gated to the calibration route. R01 retains the supplied shader and inspection-light algorithms.

- The open cylinder has 15, 30 and 60 mm diameter options. Height equals the selected diameter. The physical frame uses circumferential arc length and axial millimetres. R01 bounds the integer groove count before converting it to an effective pitch, so legal requests at both inspector endpoints remain legal after rounding and the seam still lands on an integer period. The viewport displays requested and effective pitch while preserving the requested value in the recipe. At a 0.08 mm request, the effective pitch is 0.080006604 mm at all three sizes, with 589, 1,178 and 2,356 periods.
- Chromium on Apple M2 through ANGLE Metal rendered the nine pitch/diameter cases and sampled a full cylinder orbit at 15° intervals. At the seam close-up, the largest step in the groove contribution across the seam was 0.072 display-luma units, below the ordinary cross-groove maximum of 3.00. Absolute luma variation across grooves was about 234 times the variation along them in the central macro crop. The default groove depth had zero framebuffer effect at normal magnification and changed 371,137 of 393,380 pixels at 8×. In a 225° inspection comparison, changing anisotropy from 0 to 0.8 changed 47,891 pixels, with a maximum channel delta of 57 and an image-space response axis of −68.1°.
- Matt brass and rubber spheres retained their baked product-local positions across orbit. Returning to the exact macro pose produced pixel-identical results. Grain was filtered out in the normal framing and affected 368,050 pixels for brass and 263,302 for rubber at macro scale. The inspected frames showed no UV-seam break. The deterministic three-projection lattice remains visible in the matt brass macro and can read as a directional pattern. It remains a calibration limitation for an isotropic finish.
- The inspection mode adds a directional light to the existing studio. All eight requested azimuths were captured for nickel, gold, gun metal and pearl with one camera and fixed exposure. Nickel's median model luma was 244.76–245.83 on the 0–255 display scale, so the former near-black sweep was absent. The light changes highlight contrast while leaving all four recipes unchanged. The measurements record contrast and the image-space orientation of the directional contribution wherever it is measurable.
- Exact planar studio parity held for all 72 paired disc and coupon comparisons under a pinned 884 × 445 viewport and matched projection. Legacy editor mean channel delta was zero against the isolated R5A source. The browser also passed all eight representative preset, IOR and thin-film checks and the desktop/mobile workspace regressions. The Shank Button regression used the original STL through a read-only fixture response with its existing 1 mm/raw-unit factor. The 45.956 mm extent remained intact.
- All 101 unit tests, the application TypeScript check and production build passed. The production build excludes the fixture shader and calibration workspace.

The cylinder supports axial linear brushing only. Its circular brushing, grain and oxidation are disabled. Sphere grain is experimental and supplies no curved directional brushing or oxidation. Existing product mapping stays on its documented fallback. The nickel brushing appearance, pearl optical character, rubber and matt microtexture, product mapping and factory finish matches remain open for visual calibration. Artwork integration is outside this handoff.

The R5B visual evidence package includes the cylinder orbit and seam, sphere normal and macro images, four light-sweep sheets, planar copper comparisons, the desktop workspace, and reproducible measurements. Run `scripts/e2e-local/calibrate/g1-r4b-repeatability.mjs` with `G1_COPPER_FIXTURES=disc,coupon` and `G1_PIN_FRAMEBUFFER=1` against a preserved R5A source preview first. Then point `scripts/e2e-local/calibrate/g1-r5b.mjs` at the generated directory with `G1_PLANAR_PARITY_DIR` and set `G1_EVIDENCE_DIR`.

### R5B qualification on current goal checkpoint

The R5B harness and fixture suite were rerun on current `dev` HEAD `4da1649c6094e4a561016593f57dd009107a424f`. The supplied engine algorithms remain unchanged. The harness now supports reuse of the controlled R4B planar parity report and otherwise records copper parity as `NOT_VERIFIED`; the acceptance threshold remains zero differing pixels and zero maximum channel delta. This run supplied the approved report from `/Users/a1234/.codex/visualizations/2026/12/03/wincyc-g1-r4b-r01-d4pACc`. It records 108 cross-version comparisons (disc, coupon and sphere; 36 each) and 90 within-version comparisons, all exact. The R5B rerun checked disc and coupon parity.

**Result: engineering PASS; factory visual acceptance remains pending.** The qualification used Chromium 151.0.7922.34 on Apple M2 with ANGLE Metal. The requested 0.005, 0.08 and 2 mm grooves were exercised at 15, 30 and 60 mm diameters. Whole-period counts were respectively 9,424 / 589 / 24; 18,849 / 1,178 / 48; and 37,699 / 2,356 / 95. Effective pitches stayed within the recipe bounds, the requested pitch remained in the recipe, and the displayed physical circumference matched πD.

The browser completed a 360° cylinder orbit in 15° steps without page or shader errors. The groove-contribution seam jump was 0 versus a 1.0722 maximum ordinary cross-groove step; across-groove response was 7,290 versus 189 along the groove. Nickel at its default groove depth produced zero changed pixels at normal framing and 271,700 changed pixels out of 393,380 at 8×, with maximum channel difference 2/255. The groove effect is measurable but subtle in the unaltered screenshot; no physical dimensions or official recipe were exaggerated. Anisotropy 0 versus 0.8 changed 87,128 pixels with maximum channel delta 137 and a response axis of −3°.

On the sphere, deterministic product-local grain changed 368,050 pixels for matt brass (maximum delta 26) and 263,302 for rubber (maximum delta 5) at macro scale. It was filtered at normal framing, stayed repeatable at identical camera state and changed with orbit. The 8-azimuth inspection sweeps ran on nickel, gold, gun metal and pearl without changing recipes, camera or exposure. Nickel median display luma stayed 244.76–245.83, avoiding the earlier near-black sweep. All four light sweeps and cylinder/sphere fixtures completed with no WebGL errors.

All 119 local unit tests, `npx tsc --noEmit`, production build and `git diff --check` passed. Existing Browserslist, Tailwind arbitrary-class and large-chunk warnings remain. Full rendered screenshots, measurements, report and controlled parity source are archived at `/Users/a1234/.codex/visualizations/2026/12/04/wincyc-g1-r5b-qualified/WIN-CYC-G1-R5B-Qualification.zip`.

This does not qualify factory colour/finish matching, arbitrary curved directional brushing, curved oxidation or the actual Shank Button/MO06/MO09 surface mapping. The engineering cylinder supports axial linear brushing only; circular brushing, grain and oxidation are disabled there. Sphere grain remains experimental, and actual product curved surfaces use the existing unbrushed fallback. Physical samples and owner visual acceptance remain pending.
