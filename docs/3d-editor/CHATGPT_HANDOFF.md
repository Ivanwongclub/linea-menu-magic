# Designer Studio 3D editor planning handoff

WIN-CYC Designer Studio lets buyers configure catalogue trim models with finishes, sizes, and custom branding. This source export is for planning enhancements to its browser-based 3D workflows. It covers the customer editor, a local file viewer, and the catalogue admin importer.

## Tech stack

Versions are resolved from `package-lock.json` at the source snapshot.

| Area | Stack |
| --- | --- |
| App and UI | React 18.3.1, TypeScript 5.8.3, Vite 5.4.19, React Router 6.30.1, Tailwind 3.4.17 and Radix UI primitives |
| 3D renderer | Three.js 0.162.0 (r162), React Three Fiber 8.18.0 for the React canvas and scene lifecycle, Drei 9.122.0 for controls and helpers |
| Geometry and files | Three.js OBJ, MTL, GLTF, STL and SVG loaders, `three-mesh-bvh` 0.9.15 for spatial queries, and `fflate` 0.8.2 for stored OBJ bundles |
| State and storage | Zustand 5.0.15, TanStack Query 5.83.0, Supabase JS 2.103.0, PostgreSQL, Supabase Auth and Storage |
| Verification | Node test runner for geometry, recipes and related helpers, Playwright 1.62.1 for local browser scenarios |

`three-bvh-csg` 0.0.17 is declared in the manifest. The live deboss renderer uses stencil passes. Geometry baking and manufacturing export are roadmap items.

## Where to start

1. **Entry points.** `src/App.tsx` lazy-loads the editor at `/designer-studio/editor/new?product=<slug>` and `/designer-studio/editor/:designId`. `src/features/editor/EditorRoute.tsx` dispatches to the appropriate page. The local viewer has its own route at `/designer-studio/editor/preview`. Catalogue readiness requires a stored model and confirmed scale. See `src/features/products/utils/model3d.ts`.
2. **Model ingest and scale.** Begin with `src/features/editor/lib/localModelPreview.ts` and `catalogueModel.ts`. The browser viewer accepts one GLB, STL or OBJ, with optional MTL and textures for OBJ. It uses local files and only provides inspection controls. In the admin editor, `src/components/admin/product-editor/ProductModelEditor.tsx` and `src/features/admin/hooks/useProductModel.ts` handle upload, raw bounds, scale confirmation and calibration. Admin upload stores OBJ sidecars together as an `.obj.zip` object. The catalogue GLB path flattens static mesh parts and rejects skinned or morph-target meshes. The customer editor uses the confirmed millimetre conversion factor. See `prepareModel.ts` and `EditorModel.tsx`.
3. **Rendering and interaction.** In `src/features/editor/components/`, start with `EditorViewport.tsx` and `EditorModel.tsx`. The viewport owns the R3F canvas, orbit controls, view tools and ruler. The model path handles geometry preparation, framing, appearance, parts and zones. Read `lib/renderSettings.ts`, `components/ProceduralStudio.tsx`, and `lib/studioEnvironment.ts` for the calibrated render setup. It uses PBR Neutral tone mapping, sRGB output and a procedural PMREM environment. `lib/finishMaterial.ts`, `shaderPatch.ts` and `twoTone.ts` implement finish rendering. `ambientOcclusion.ts` and `occlusionWorker.ts` cover the worker-based bake.
4. **Branding and workspace.** Read `components/branding/BrandingMeshes.tsx` with `lib/textLayout.ts`, `logoGeometry.ts` and `reliefGeometry.ts` for text and SVG logos, straight or circular placement, and visual emboss and deboss. `components/branding/Handles.tsx` connects Three.js projection to the on-screen drag handles. `components/workspace/` covers the docked desktop layout and mobile sheet. `components/ManufacturingStrip.tsx` displays threshold checks.
5. **Persistence.** `store/useEditorStore.ts` manages the live editor and undo/redo. `lib/recipe.ts` defines the versioned recipe, `lib/anonymousDraft.ts` handles local drafts, and `hooks/useAutosaveDraft.ts`, `hooks/useDesignVersions.ts` and `lib/versionSnapshot.ts` cover signed-in saves. See Supabase's generated types and the Designer Studio and model-scale migrations for storage contracts and row policies.

Paths under steps 2 to 5 that begin with `components/`, `hooks/`, `lib/` or `store/` are relative to `src/features/editor/`, unless a full repository path is shown.

## Planning context

- Use `docs/3d-editor/STATUS.md` for phase history, `wincyc-designer-studio-architecture.md` for the design, and `wincyc-3d-editor-units-and-recovery-rulings.md` for units and geometric constraints. The status document predates commits `c012208` and `35aee60`, which added local preview and expanded catalogue upload formats. Prefer the snapshot source where documentation and behavior differ.
- The status document lists sharing, quote workflow, spec-sheet PDF, full buyer upload editing and manufacturing bake/export as later phases. The local viewer and admin importer are existing entry points with narrower scope than the full buyer upload phase.
- `scripts/e2e-local/` contains local verification scenarios. Useful starting points include `editor-scale`, `cms-model-scale`, `render-calibration`, `relief-layers`, `zones`, `design-versions` and `workspace`. Treat old results in the status document as historical evidence.
- The ZIP is a source reference for planning. Use the GitHub checkout to run the app or the complete test harness. The ZIP includes authoring source, selected integration files, schema definitions, dependency locks and test code. Runtime environment files, media, model fixtures, database seed data and build outputs are outside the export.

## Copy into a new ChatGPT chat

> Help me plan enhancements to WIN-CYC Designer Studio. Start with this handoff and the matching source snapshot. Read the relevant implementation files before answering. Identify the current Three.js render and import pipeline, the state and persistence boundaries, and the gaps that matter for the enhancements I describe. Confirm which customer, admin or local preview workflow each proposal applies to. For each agreed enhancement, outline the affected files, dependencies, trade-offs, migration implications, and acceptance checks. Keep this discussion at the planning level.
