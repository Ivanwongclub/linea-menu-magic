# e2e-local — real-write verification against a local Supabase stack

Typecheck and lint do not tell you whether a write reaches the database
correctly (the Phase 5 `id = null` insert bug passed both). This harness
stands up a disposable Supabase stack from the repo's own migrations, grants
a catalogue-editor account, runs the app against that stack, drives a real
browser through the `/admin` UI, and reads the result back with the service
role so scenarios can assert on what was actually stored.

## Running everything

`npm run e2e:suite` (`suite.sh`) is the way to run the whole suite. It allocates
a unique Supabase project ID, scratch directory and service ports, boots that
isolated stack once, then runs every scenario in `scenarios/`, sorted, one at a
time, recording pass/fail per scenario and exiting non-zero if any fails. A
scenario that asserts on `E2E_BUILD` is given build mode automatically and
marked `[build]` in the output, so a plain sweep is not silently red.

It **leaves the stack up** when it finishes. The output prints the exact
environment and `e2e:down` command for that isolated stack; use those values
to stop it when done.

Two environment knobs matter:

- `E2E_PORT` — the dev server port. **The runner refuses to start on an
  occupied port** and names the process holding it. This is deliberate:
  `run.mjs` treats any answer on the port as "the dev server is ready", so an
  unrelated listener (an `ssh -L` forward on 8080, say) used to be served to
  the browser as if it were the app, producing fast and nonsensical failures.
  Pass `E2E_PORT=<free port>` rather than killing the holder blindly.
- `E2E_ACTION_TIMEOUT` — default 30000 ms, read once in `lib/browser.mjs` and
  applied via `page.setDefaultTimeout`, with each explicit wait's own literal
  as a floor. This is the one knob to raise on a loaded box; the dnd-kit
  pick-up probe keeps its own 2000 ms exemption, as commented at that call.
- `E2E_SUITE_SKIP_UP=1` — reuse an already-booted stack instead of bringing
  one up.
- `E2E_PROJECT_ID` and `E2E_PORT_BASE` — required by manual `e2e:up`,
  `e2e:run`, and `e2e:down` commands. The ID must differ from the repository
  project's ID. The stack refuses to start/reset/stop without this explicit
  isolation identity and matching service ports. `e2e:suite` generates both
  automatically; when using `E2E_SUITE_SKIP_UP=1`, provide both values for
  the already-running stack.

**Baseline: 47/47 on 2026-09-23**, 19m 18s, default action timeout, port 8123.
That is the *first* mechanical full-suite figure. Every earlier "47/47" was
assembled by hand from individual scenario runs — those are not a baseline.
The numbers live in `docs/3d-editor/STATUS.md`.

## What it does

- `E2E_PROJECT_ID=wincyc-e2e-my-run E2E_PORT_BASE=55420 npm run e2e:up` — copies
  `supabase/` to a project-specific scratch directory
  (`$TMPDIR/linea-e2e-local-<project-id>`, override with `E2E_LOCAL_DIR`), slots the seed
  files from `seed/` into the migration order, runs `supabase start` and a
  forced `supabase db reset` (a plain `start` can silently restore a stale
  backup), writes `status.json`, and creates/grants the editor account
  `e2e-editor@local.test` / `E2eEditor!2026`.
- `E2E_PROJECT_ID=wincyc-e2e-my-run E2E_PORT_BASE=55420 npm run e2e:run -- scenarios/<name>.mjs` — boots `npm run dev` on port
  8080 (`E2E_PORT` to change) with `VITE_SUPABASE_URL`/`_PUBLISHABLE_KEY`
  pointed at the local stack, launches headless Chromium, runs the scenario,
  prints its return value as JSON (plus any browser console errors), and
  tears the dev server down. Exit code 1 and `last-failure.png` on failure.
  `E2E_VERBOSE=1` shows the dev server output.
- `npm run e2e:types` — regenerates `src/integrations/supabase/types.ts`
  from the running local stack, i.e. from the repo's migrations. Run it after
  adding a migration; it never talks to production.
- `E2E_PROJECT_ID=wincyc-e2e-my-run E2E_PORT_BASE=55420 npm run e2e:down` — `supabase stop --no-backup` and deletes the scratch
  directory.
- `node --test "scripts/e2e-local/unit/*.test.mjs"` — pure-function unit
  tests (no stack, no browser), e.g. `brandingRecovery` on synthetic geometry.

The repo's `supabase/` directory is never touched, and nothing here ever
connects to production.

## `seed/` — why it exists

P20 found that the migrations folder alone cannot reconstruct production:
two `flipbook_brochures` rows were entered directly and a later migration
(`20260414175102_…`) assumes they exist, so a fresh replay fails there.
`seed/20260414175101_production_only_rows.sql` carries those rows and is
copied into the scratch migrations folder just ahead of that migration,
making the replay reproducible. It is not applied to production. If you
find another production-only dependency, add a `seed/<timestamp>_*.sql`
dated just before the migration that needs it.

## What it needs installed

- **Docker** (Supabase's local stack runs in containers).
- **Supabase CLI** via Homebrew: `brew install supabase/tap/supabase`. The
  npm-distributed `supabase` package is broken on darwin-arm64; the harness
  prefers `/opt/homebrew/bin/supabase` and falls back to `supabase` on PATH
  (`SUPABASE_BIN` overrides).
- **Node 18+** and `npm install` (brings `playwright` as a devDependency),
  then `npx playwright install chromium` once for the browser binary.

## Adding a scenario

Create `scenarios/<name>.mjs` exporting a default async function. It
receives one object:

| key | what it is |
|---|---|
| `page` | Playwright page, fresh context, not signed in |
| `base` | app URL, e.g. `http://localhost:8080` |
| `admin` | supabase-js client with the **service role** — bypasses RLS, use it to seed state and read back |
| `editor` | `{ email, password, userId }` of the catalogue-editor account |
| `status` | parsed `supabase status` output (API URL, keys) |
| `h` | helpers: `login(editor)`, `openProduct(id)`, `dismissCookies()`, `waitForToast(regex)`, `toasts()`, `selectOption(trigger, optionName)` |

Use `node:assert/strict` for assertions and return a small object that
summarises what was verified — it is printed on success.

```js
import assert from "node:assert/strict";

export default async function ({ page, admin, editor, h }) {
  const { data: product } = await admin.from("products").select("id").eq("slug", "sample-hook-and-loop").single();
  await h.login(editor);
  await h.openProduct(product.id);
  // ...drive the UI...
  await h.waitForToast(/Saved/);
  const { data } = await admin.from("some_table").select("*").eq("product_id", product.id);
  assert.equal(data.length, 1);
  return { rows: data.length };
}
```

Conventions worth knowing when writing selectors: the cookie banner is a
fixed `z-[200]` overlay on every route (`h.login` dismisses it); Radix
`Select`s are driven with `h.selectOption`; success and error messages are
sonner toasts (`[data-sonner-toast]`); reorderable lists respond to the
keyboard (focus the drag handle, Space, Arrow keys, Space).

## Scenarios

- `model-import.mjs` — owns a temporary QA product: OBJ + MTL + texture folder upload (including relative subdirectories), original bytes, actual canvas colours, per-part colour/hide and text, undo, autosave/version/reload, local imports, invalid replacement protection and STL upload/reopen. Removes its product, designs and Storage files afterwards.
- `size-variants.mjs` — Phase 5 sizes: insert, upsert + insert batch, generated ligne.
- `colour-finish.mjs` — Phase 6 colours and finishes, including the three metal-gate trigger cases.
- `finish-picker-layout.mjs` — the attached list and default selector render below a viewport-bounded picker (regression for "nothing below the grid").
- `admin-i18n.mjs` — the CMS renders in the stored language and the header switcher changes it live.
- `finish-manager.mjs` — Phase 7: filtered bulk `is_public`, per-finish edit with locked identity, create with the standard/code rule, first-time code set then locked.
- `swatch-renderer.mjs` — the four nickels render on four branches of the material model (mirror / brushed / matt / sand); changing a surface axis in the manager recomputes roughness/anisotropy; hand-set values are respected until an axis changes.
- `seed-publish.mjs` — M4 Step 0: a placeholder seed publishes from the editor after a confirmation; bulk actions still skip seeds.
- `product-images.mjs` — Phase 8: multi-file upload through the dropzone (resized client-side, EXIF-safe), reorder, primary change, alt text, delete removes file and row; anonymous read sees the gallery.
- `finish-swatch.mjs` — Phase 8: upload a photographed swatch on a finish, it replaces the rendered material; remove clears the column and deletes the object.
- `product-language-tabs.mjs` — name/description under English / 繁體 / 简体 tabs, other fields always visible, header switcher leaves the active tab alone, trilingual read-back.
- `public-taxonomy.mjs` — M4 Steps 1 + 3: anonymous `/products` reads families/categories from the database (sidebar, mega-menu, chips, 繁體 names); empty categories and families are hidden and counts are real published counts; the Segments block exists only with more than one segment; a category narrows within its family and a category elsewhere releases the family; the listing count matches the database; draft and archived products never appear; an unknown family yields nothing; Designer Studio chips and Featured Trims use the same source.
- `home-links.mjs` — M4 Step 5: footer, home category tiles and hero CTAs link to `?family=`/`?category=` filters on the database taxonomy; an empty family is omitted from the footer and falls back to the full listing elsewhere; no hash links remain; following a link lands on the database count.
- `finish-facets.mjs` — M4 Step 4: the finish facet rail on `/products` appears only while the category scope has metal products; OR within an axis, AND across; a product matches if any attached finish matches; selection lives in the URL as `finish=axis:CODE`; chips remove it; a non-metal scope hides the rail.
- `sidebar-layout.mjs` — M4 close-out: the `/products` sidebar is sticky and bounded to the viewport with its own scroll; measured — with the column scrolled to its bottom the finish rail sits inside the viewport and the page has not moved; with many categories families collapse by default with product counts, and the family in play stays open.
- `product-detail-data.mjs` — M5 item 1: the single query `useProduct` issues, checked as an anonymous viewer on the real detail page. A fully populated product, a bare one and a non-metal one with colours; typed specification columns, typed material, attachment, size variants, colours, compliance and finishes all arrive; a finish that is not public comes back as a null embed and is dropped; an unknown slug and a draft product are "not found", not an error.
- `legacy-overrides.mjs` — M5 item 2: a deliberately wrong `name_en`/`description_en` is planted in the database and never renders; the storefront reads `name`/`name_zh_hant`/`name_zh_hans` through `localizedName` on the detail page and the cards, search matches the Chinese name, and saving in the CMS clears both overrides while leaving the trilingual columns untouched.
- `product-gallery.mjs` — M5 item 3: the hero opens on the image flagged primary while the strip follows sort_order; editor `alt_text` is used and generated when absent; the lightbox counts, navigates, zooms and closes on Escape; a single image renders no thumbnail strip; a product with no images gets a typographic empty state carrying its category, item code and a sample offer, in the interface language; no bundled stock photograph reaches the page.
- `product-specs.mjs` — M5 item 4: the typed columns drive the specification table in reading order, values are formatted (days, MOQ unit, lead-time range, booleans as words), a JSON blob planted on the row never renders, `logo_customisable` is never shown, both compliance systems appear labelled apart, the Overview block carries only item code / MOQ / lead time, a product with nothing recorded shows no table at all, the material line falls back to the legacy map, and every label translates.
- `product-sizes.mjs` — M5 item 5: the size control opens on the variant flagged default rather than the first, weight and thickness follow the selection, ligne shows alongside millimetres on round sizes and is suppressed on labelled non-round hardware, a single variant still renders and a product with none renders no control; also asserts the whole detail page, not just the spec table, speaks the interface language.
- `product-colour-finish.mjs` — M5 item 6: a metal product shows its attached public finishes as swatches from the shared finishes module, opening on the default rather than the first, with the private one withheld and its colour rows ignored; selecting a finish changes the name and CYC code and leaves the hero image untouched; a non-metal product shows colour chips coloured by their hex; a product that is neither renders no section at all; both carry the indicative-swatch line and both translate.
- `brand-scoped-product.mjs` — M5 item 7: a product with `brand_id` set is readable only by that brand's members and by catalogue editors, checked at the API boundary and then in the page; an anonymous visitor and a signed-in outsider get the not-found page with no name, item code, spec table or gallery leaking, and no error; the member and the editor see the product normally.
