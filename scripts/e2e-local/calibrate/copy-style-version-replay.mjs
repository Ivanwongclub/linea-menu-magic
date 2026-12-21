import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { deflateSync } from "node:zlib";
import { chromium } from "playwright";
import { unzipSync } from "fflate";

const base = process.env.G1_BASE_URL ?? "http://127.0.0.1:4186";
const evidence = process.env.G1_EVIDENCE_DIR ?? "/Users/a1234/.codex/visualizations/2026/12/06/wincyc-copy-style-version-replay";
const localEnv = await readFile(".env", "utf8").catch(() => "");
const supabaseUrl = localEnv.match(/^\s*VITE_SUPABASE_URL\s*=\s*["']?([^"'#\s]+)/m)?.[1];
if (!supabaseUrl) throw new Error("The mocked browser fixture needs the local VITE_SUPABASE_URL to derive Supabase's local storage key.");
const supabaseProjectRef = new URL(supabaseUrl).hostname.split(".")[0];
const authStorageKey = `sb-${supabaseProjectRef}-auth-token`;
const designId = "design-reopen-fixture";
const versionId = "version-reopen-fixture";
const modelPath = "history/model.obj";
const currentModelPath = "current/model.obj";
const modelBytes = Buffer.from("mtllib materials.mtl\no PartSource\nv -10 -8 0\nv 2.5 -8 0\nv 2.5 8 0\nv -10 8 0\nusemtl Brass\nf 1 2 3 4\no PartTarget\nv 2.5 -8 0\nv 10 -8 0\nv 10 8 0\nv 2.5 8 0\nusemtl Brass\nf 5 6 7 8\n");
const materialBytes = Buffer.from("newmtl Brass\nKd 0.7 0.4 0.2\nmap_Kd texture.png\n");
function pngChunk(type, data) {
  const name = Buffer.from(type);
  const body = Buffer.concat([name, data]);
  let crc = 0xffffffff;
  for (const byte of body) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE((crc ^ 0xffffffff) >>> 0);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  return Buffer.concat([length, body, checksum]);
}
const textureHeader = Buffer.alloc(13);
textureHeader.writeUInt32BE(1, 0); textureHeader.writeUInt32BE(1, 4); textureHeader[8] = 8; textureHeader[9] = 6;
const textureBytes = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  pngChunk("IHDR", textureHeader),
  pngChunk("IDAT", deflateSync(Buffer.from([0, 255, 255, 255, 255]))),
  pngChunk("IEND", Buffer.alloc(0)),
]);
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
async function waitForMockDraft(predicate, description, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error(`Timed out waiting for mocked draft: ${description}`);
}
const digest = sha(modelBytes);
const now = Math.floor(Date.now() / 1000);
const user = { id: "mock-editor-user", aud: "authenticated", role: "authenticated", email: "mock@local.test", app_metadata: { provider: "email", providers: ["email"] }, user_metadata: {}, created_at: new Date().toISOString() };
const session = { access_token: "mock-access-token", token_type: "bearer", expires_in: 3600, expires_at: now + 3600, refresh_token: "mock-refresh-token", user };
const product = {
  id: "product-reopen-fixture", slug: "version-reopen-fixture", name: "Version Reopen Fixture", item_code: "E2E-VERSION-REOPEN",
  model_storage_path: currentModelPath, default_finish_id: null, model_scale_status: "confirmed", model_scale_factor: 1,
  model_scale_reference_variant_id: "size-reopen-fixture", model_branding_groups: [], model_branding_reference: null,
  material: { is_metal: false }, product_size_variants: [{ id: "size-reopen-fixture", size_label: "20 mm", size_ligne: null, size_primary_mm: 20, is_default: true, sort_order: 0 }], product_colours: [],
};
const officialPaintFinish = {
  id: "finish-official-paint-fixture", cyc_code: "CYC-E2E-PAINT", factory_name_en: "E2E Official Paint", factory_name_zh_hant: null, factory_name_zh_hans: null,
  marketing_name: "E2E Official Paint", marketing_name_zh_hant: null, marketing_name_zh_hans: null, process: { name: "Paint", name_zh_hant: null, name_zh_hans: null, code: "PAINT", min_feature_mm: null, min_deboss_depth_mm: null, max_deboss_depth_mm: null },
  base_color_hex: "#445566", hex_approx: "#445566", metalness: 0, roughness: 0.6, anisotropy: 0, clearcoat: 0, clearcoat_roughness: 0, swatch_url: null, status: "active", is_public: true,
  base_family: null, surface: null, tone: null, effect: null, tint: null, coating: null, pattern: null,
};
const snapshot = {
  snapshot_version: 2, saved_at: new Date().toISOString(),
  product: { id: product.id, slug: product.slug, name: product.name, item_code: product.item_code, is_metal: false },
  finish: null, size_variant: { id: "size-reopen-fixture", size_label: "20 mm", size_ligne: null, size_primary_mm: 20 }, colour: null,
  model: { storage_path: modelPath, sha256: digest, scale_factor: 1, scale_status: "confirmed", scale_reference_variant_id: "size-reopen-fixture", scale_reference_size_primary_mm: 20, branding_group_indices: [], dependencies: [
    { storage_path: "history/materials.mtl", sha256: sha(materialBytes) },
    { storage_path: "history/texture.png", sha256: sha(textureBytes) },
  ] },
};
const makeLayer = (id, value, hex, opacity, reliefDepth, textSize) => ({
  id, kind: "text", visible: true, opacity,
  content: { type: "text", value, font: { source: "bundled", key: "poppins-semibold" } },
  style: { text_size_mm: textSize, letter_spacing_mm: 0 },
  placement: { layout: "straight", centre_mm: { x: id.endsWith("-source") ? -5 : id === "copy-target" ? 0 : 5, y: id.startsWith("group-") ? -3 : 2 }, rotation_deg: 7, radius_mm: 7, arc_position_deg: 0, direction: "cw", baseline_offset_mm: 0, conform: true },
  relief: { type: "emboss", depth_mm: reliefDepth, bevel_mm: 0.05 },
  appearance: { mode: "paint", finish_id: null, custom: { hex, pantone: null } }, fill: null,
});
const versionRecipe = { recipe_version: 3, source_version_id: versionId, size_variant_id: "size-reopen-fixture", finish_id: null, colour_id: null, view: { ruler: false, original_lettering: false }, layers: [
  makeLayer("copy-target", "B", "#3366CC", 0.75, 0.2, 1.5),
  makeLayer("copy-source", "A", "#B87333", 0.42, 0.7, 2),
  makeLayer("copy-untouched", "C", "#55AA77", 0.8, 0.4, 1.8),
  makeLayer("group-layer-target", "D", "#886644", 0.65, 0.25, 1.6),
  makeLayer("group-layer-source", "E", "#668844", 0.55, 0.3, 1.6),
], part_colours: { "0": "#B87333", "1": "#3366CC" }, hidden_groups: [], zones: [
  { id: "zone-target", name: "Target zone", method: "plane", plane: { axis: "y", at_mm: -1, side: "above" }, groups: null, faces: null, appearance: { mode: "paint", finish_id: null, custom: null, colour_hex: "#3366CC" } },
  { id: "zone-source", name: "Source zone", method: "plane", plane: { axis: "y", at_mm: 1, side: "above" }, groups: null, faces: null, appearance: { mode: "paint", finish_id: null, custom: null, colour_hex: "#B87333" } },
], paint_groups: [
  { id: "group-target", name: "Target group", members: [{ kind: "part", id: "1" }, { kind: "layer", id: "group-layer-target" }], gradient: { from: "#000000", to: "#FFFFFF", angle: 0, midpoint: 0.5 } },
  { id: "group-source", name: "Source group", members: [{ kind: "part", id: "0" }, { kind: "layer", id: "group-layer-source" }], colour_hex: "#AA3311" },
] };
const design = { id: designId, name: "Historical model reopen", product_id: product.id, draft_recipe: versionRecipe, current_version_id: versionId };
const versionRows = new Map([[versionId, { id: versionId, design_id: designId, version_number: 1, label: "Original", author_kind: "buyer", created_at: new Date().toISOString(), recipe: versionRecipe, snapshot }]]);
let nextVersionNumber = 2;
const requests = [];
let corruptHistoricalModel = false;

await mkdir(evidence, { recursive: true });
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
  await page.addInitScript(({ authSession, storageKey }) => {
    localStorage.setItem(storageKey, JSON.stringify(authSession));
  }, { authSession: session, storageKey: authStorageKey });
  await page.route("**/*", async route => {
    const request = route.request();
    const url = new URL(request.url());
    requests.push({ method: request.method(), path: url.pathname, query: url.search });
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "GET,POST,PATCH,OPTIONS", "access-control-allow-credentials": "true" };
    if (url.origin === new URL(base).origin || ["fonts.googleapis.com", "fonts.gstatic.com"].includes(url.hostname)) return route.continue();
    if (url.pathname === "/auth/v1/user") return route.fulfill({ json: user, headers });
    if (url.pathname.startsWith("/auth/v1/")) return route.fulfill({ json: { access_token: session.access_token, token_type: "bearer", expires_in: 3600, refresh_token: session.refresh_token, user }, headers });
    if (url.pathname.startsWith("/rest/v1/")) {
      if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      if (url.pathname.endsWith("/designs") && request.method() === "GET") return route.fulfill({ json: [design], headers });
      if (url.pathname.endsWith("/designs") && request.method() === "PATCH") {
        const patch = request.postDataJSON();
        if (patch.draft_recipe) design.draft_recipe = patch.draft_recipe;
        if (patch.current_version_id) design.current_version_id = patch.current_version_id;
        return route.fulfill({ json: [{ id: designId }], headers });
      }
      if (url.pathname.endsWith("/design_versions")) {
        if (request.method() === "POST") {
          const body = request.postDataJSON();
          const input = Array.isArray(body) ? body[0] : body;
          const id = `version-copy-${nextVersionNumber}`;
          const row = { id, design_id: designId, version_number: nextVersionNumber++, label: input.label, author_kind: input.author_kind ?? "buyer", created_by: input.created_by, created_at: new Date().toISOString(), recipe: input.recipe, snapshot: input.snapshot };
          versionRows.set(id, row);
          return route.fulfill({ status: 201, json: [{ id: row.id, version_number: row.version_number, label: row.label, author_kind: row.author_kind, created_at: row.created_at }], headers: { ...headers, "content-range": "*/1" } });
        }
        const requestedId = new URLSearchParams(url.search).get("id")?.replace(/^eq\./, "");
        if (requestedId) {
          const row = versionRows.get(requestedId);
          return route.fulfill({ json: row ? { recipe: row.recipe, snapshot: row.snapshot } : [], headers });
        }
        const query = url.search;
        if (query.includes("version_number") && query.includes("limit=1")) {
          const latest = [...versionRows.values()].sort((a, b) => b.version_number - a.version_number)[0];
          return route.fulfill({ json: latest ? [{ version_number: latest.version_number }] : [], headers });
        }
        return route.fulfill({ json: [...versionRows.values()].sort((a, b) => b.version_number - a.version_number).map(({ id, version_number, label, author_kind, created_at }) => ({ id, version_number, label, author_kind, created_at })), headers });
      }
      if (url.pathname.endsWith("/products")) return route.fulfill({ json: [product], headers });
      if (url.pathname.endsWith("/finishes")) return route.fulfill({ json: [officialPaintFinish], headers });
      if (url.pathname.endsWith("/product_model_formats") || url.pathname.endsWith("/product_finishes") || url.pathname.endsWith("/brand_memberships")) return route.fulfill({ json: [], headers });
      if (url.pathname.endsWith("/rpc/user_is_catalogue_editor")) return route.fulfill({ json: false, headers });
      return route.fulfill({ json: [], headers });
    }
    if (url.pathname.endsWith("/product-models/history/materials.mtl") || url.pathname.endsWith("/product-models/current/materials.mtl")) {
      return route.fulfill({ body: materialBytes, headers, contentType: "text/plain" });
    }
    if (url.pathname.endsWith("/product-models/history/texture.png") || url.pathname.endsWith("/product-models/current/texture.png")) {
      const bytes = corruptHistoricalModel && url.pathname.includes("/history/") ? Buffer.from("different texture bytes") : textureBytes;
      return route.fulfill({ body: bytes, headers, contentType: "image/png" });
    }
    if (url.pathname.endsWith(`/product-models/${modelPath}`) || url.pathname.endsWith(`/product-models/public/${modelPath}`) || url.pathname.endsWith(`/product-models/${currentModelPath}`)) {
      return route.fulfill({ body: modelBytes, headers, contentType: "text/plain" });
    }
    return route.abort();
  });

  const open = async () => {
    await page.goto(`${base}/designer-studio/editor/${designId}`, { waitUntil: "domcontentloaded" });
    const consent = page.getByRole("button", { name: "Reject All" });
    if (await consent.isVisible().catch(() => false)) await consent.click();
  };
  await open();
  await page.waitForFunction(() => !!document.querySelector('[data-testid="editor-viewport"] canvas') || !!document.querySelector('[data-testid="editor-viewport"]'), { timeout: 30000 });
  if (!await page.getByTestId("editor-viewport").count()) {
    throw new Error(`Historical version could not be restored: ${await page.locator("body").innerText()}`);
  }
  let viewport = page.getByTestId("editor-viewport");
  await viewport.locator("canvas").first().waitFor({ timeout: 30000 });
  await page.waitForFunction(() => document.querySelector('[data-testid="editor-viewport"]')?.getAttribute("data-model-mesh-total") === "2");
  assert.ok(requests.some(item => item.path.endsWith("/product-models/history/model.obj")), "the historic Storage object is requested");
  assert.ok(requests.some(item => item.path.endsWith("/product-models/history/materials.mtl")) && requests.some(item => item.path.endsWith("/product-models/history/texture.png")), "external MTL and texture resources are requested and verified");
  assert.ok(!requests.some(item => item.path.endsWith("/product-models/current/model.obj")), "reopen does not silently use the current product model");
  // Copy a selected source layer's complete compatible style to one selected target,
  // then save and reload that exact recipe through the named-version UI.
  const layerRows = page.getByTestId("text-layer-row");
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="text-layer-row"]').length === 5, null, { timeout: 20000 });
  await layerRows.nth(1).getByTestId("text-layer-select").locator("button").click();
  await layerRows.nth(0).getByTestId("text-layer-select").locator("button").click({ modifiers: ["Shift"] });
  await page.getByTestId("bulk-selection-panel").waitFor();
  await page.getByTestId("copy-layer-style-button").click();
  const copyReview = page.getByTestId("copy-layer-style-review");
  await copyReview.waitFor();
  assert.equal(await copyReview.getAttribute("data-eligible"), "1", "only the selected destination is eligible");
  await page.getByTestId("apply-copy-layer-style").click();
  await waitForMockDraft(() => design.draft_recipe.layers.find(layer => layer.id === "copy-target")?.appearance.custom.hex === "#B87333", "layer style autosave");
  const copiedDraftTarget = design.draft_recipe.layers.find(layer => layer.id === "copy-target");
  const copiedDraftSource = design.draft_recipe.layers.find(layer => layer.id === "copy-source");
  const untouchedDraftLayer = design.draft_recipe.layers.find(layer => layer.id === "copy-untouched");
  assert.equal(copiedDraftSource.appearance.custom.hex, "#B87333");
  assert.equal(copiedDraftTarget.appearance.custom.hex, "#B87333");
  assert.equal(copiedDraftTarget.opacity, 0.42);
  assert.equal(copiedDraftTarget.content.value, "B", "copy preserves target text");
  assert.equal(copiedDraftTarget.placement.centre_mm.x, 0, "copy preserves target placement");
  assert.equal(untouchedDraftLayer.appearance.custom.hex, "#55AA77", "unselected layer remains unchanged");

  // Copy one selected zone's appearance onto another without moving its surface plane.
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="zone-row"]').length === 2);
  // The active selection is the style source. Select the target first, then
  // add the source with a modifier so the source remains active deterministically.
  await page.locator('[data-zone-id="zone-target"][data-testid="zone-row"]').click();
  await page.locator('[data-zone-id="zone-source"][data-testid="zone-row"]').click({ modifiers: ["Control"] });
  await page.waitForFunction(() => [...document.querySelectorAll('[data-testid="zone-row"]')].every(row => row.getAttribute("data-selected") === "true"));
  await page.getByTestId("bulk-selection-panel").waitFor();
  await page.getByTestId("copy-zone-style-button").click();
  const zoneReview = page.getByTestId("copy-zone-style-review");
  await zoneReview.waitFor();
  assert.equal(await zoneReview.getAttribute("data-eligible"), "1");
  assert.match(await zoneReview.innerText(), /Target zone/, "review identifies the target before applying the source style");
  await page.getByTestId("apply-copy-zone-style").click();
  await waitForMockDraft(() => design.draft_recipe.zones.find(zone => zone.id === "zone-target")?.appearance.colour_hex === "#B87333", "zone style autosave");
  const copiedDraftTargetZone = design.draft_recipe.zones.find(zone => zone.id === "zone-target");
  assert.equal(copiedDraftTargetZone.appearance.colour_hex, "#B87333");
  assert.equal(copiedDraftTargetZone.plane.at_mm, -1, "zone copy preserves target surface geometry");

  // Part style uses copy-then-paste: the source and destination are real OBJ groups.
  const partsToggle = page.getByTestId("parts-toggle");
  if (await partsToggle.getAttribute("aria-expanded") !== "true") await partsToggle.click();
  const sourcePartRow = page.locator('[data-testid="part-row"][data-index="0"]');
  const targetPartRow = page.locator('[data-testid="part-row"][data-index="1"]');
  await sourcePartRow.waitFor();
  await targetPartRow.waitFor();
  await sourcePartRow.getByTestId("part-select").click();
  await page.getByTestId("part-properties").getByTestId("copy-part-style-button").click();
  await targetPartRow.getByTestId("part-select").click();
  await page.getByTestId("part-properties").getByTestId("copy-part-style-button").click();
  await waitForMockDraft(() => design.draft_recipe.part_colours["1"] === "#B87333", "part style autosave");
  assert.equal(design.draft_recipe.part_colours["0"], "#B87333");
  assert.equal(design.draft_recipe.part_colours["1"], "#B87333", "part style paste changes the target part");

  // Paint groups are compatible custom-colour targets. Their group fill
  // intentionally replaces member tint/gradient overrides, while official
  // finish identity remains unavailable at group scope.
  const groupSection = page.getByTestId("paint-groups-section");
  await groupSection.waitFor();
  const groupToggle = page.getByTestId("paint-groups-toggle");
  if (await groupToggle.getAttribute("aria-expanded") !== "true") await groupToggle.click();
  const paintGroups = page.getByTestId("paint-group-select");
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="paint-group-select"]').length === 2);
  if (await paintGroups.nth(0).getAttribute("aria-pressed") !== "true") await paintGroups.nth(0).click();
  const exportOpen = page.getByTestId("design-export-open");
  await exportOpen.click();
  const exportPanel = page.getByTestId("design-export-panel");
  await exportPanel.waitFor();
  const exportScopes = exportPanel.locator('[data-testid="export-scope-all"], [data-testid="export-scope-selection"]');
  assert.equal(await exportScopes.nth(1).isEnabled(), true, "a valid Paint Group enables selected geometry export");
  await exportScopes.nth(1).click();
  await exportPanel.getByTestId("export-preview").waitFor();
  assert.equal(await exportPanel.getByTestId("export-summary").locator("b").evaluateAll(nodes => nodes.slice(0, 2).reduce((n, el) => n + Number(el.textContent), 0)), 2, "the group exports both targets");
  assert.ok(await exportPanel.getByTestId("design-export-download").isEnabled(), await exportPanel.innerText());
  const selectedGroupDownloadPromise = page.waitForEvent("download");
  await exportPanel.getByTestId("design-export-download").click();
  const selectedGroupDownload = await selectedGroupDownloadPromise;
  assert.match(selectedGroupDownload.suggestedFilename(), /\.obj\.zip$/i);
  const selectedGroupPath = await selectedGroupDownload.path();
  assert.ok(selectedGroupPath, "selected Paint Group export creates a browser download");
  const selectedGroupFiles = unzipSync(await readFile(selectedGroupPath));
  const selectedGroupObj = new TextDecoder().decode(selectedGroupFiles["design.obj"]);
  assert.ok(selectedGroupFiles["design.mtl"], "selected Paint Group export includes its MTL sidecar");
  const selectedObjectNames = [...selectedGroupObj.matchAll(/^o (.+)$/gm)].map(match => match[1]);
  assert.equal(selectedObjectNames.length, 2, "the one-part, one-layer Paint Group exports its two member meshes");
  await page.screenshot({ path: `${evidence}/paint-group-selected-export-1440x900.png`, animations: "disabled" });
  await exportScopes.nth(0).click();
  const allDownloadPromise = page.waitForEvent("download");
  await exportPanel.getByTestId("design-export-download").click();
  const allDownload = await allDownloadPromise;
  const allPath = await allDownload.path();
  assert.ok(allPath, "whole-design comparison export creates a browser download");
  const allFiles = unzipSync(await readFile(allPath));
  const allObj = new TextDecoder().decode(allFiles["design.obj"]);
  const allObjectNames = [...allObj.matchAll(/^o (.+)$/gm)].map(match => match[1]);
  assert.ok(allObjectNames.length > selectedObjectNames.length, "Paint Group download excludes unselected design geometry");
  assert.ok(selectedObjectNames.includes("PartTarget"), `the selected group's model part is exported: ${JSON.stringify(selectedObjectNames)}`);
  assert.ok(!selectedObjectNames.includes("PartSource"), "the unselected model part is excluded from the group export");
  await exportPanel.getByRole("button", { name: "Close" }).click();
  if (process.env.G1_STOP_AFTER_SELECTED_GROUP_EXPORT === "1") {
    assert.deepEqual(errors, [], `browser errors: ${errors.join(" | ")}`);
    console.log(JSON.stringify({ selectedPaintGroupExport: true, selectedExportObjectCount: selectedObjectNames.length, fullExportObjectCount: allObjectNames.length, groupMtlIncluded: true, browserErrors: 0, backend: "fully mocked; no database or Storage writes", screenshot: `${evidence}/paint-group-selected-export-1440x900.png`, evidence }, null, 2));
    await browser.close();
    process.exit(0);
  }
  const paletteIcon = page.locator('[data-testid="selection-appearance-panel"] svg.lucide-palette');
  await paletteIcon.waitFor();
  const paletteIconColour = await paletteIcon.evaluate(icon => getComputedStyle(icon).color);
  const paletteChannels = paletteIconColour.match(/[\d.]+/g)?.slice(0, 3).map(Number) ?? [];
  assert.equal(paletteChannels.length, 3, "selection palette icon has a computed RGB colour");
  assert.ok(Math.max(...paletteChannels) - Math.min(...paletteChannels) <= 2, `selection palette icon stays neutral rather than blue (${paletteIconColour})`);
  // Shift-select the contiguous range; Source group is the active final row.
  if (await paintGroups.nth(0).getAttribute("aria-pressed") !== "true") await paintGroups.nth(0).click();
  await paintGroups.nth(1).click({ modifiers: ["Shift"] });
  await page.waitForFunction(() => [...document.querySelectorAll('[data-testid="paint-group-select"]')].every(button => button.getAttribute("aria-pressed") === "true"), null, { timeout: 3000 });
  const selectedGroupCue = await page.locator('[data-testid="paint-group-row"][data-selected="true"]').first().evaluate(row => {
    const header = row.querySelector("button[data-testid='paint-group-select']").parentElement;
    return { border: getComputedStyle(row).borderTopColor, background: getComputedStyle(header).backgroundColor };
  });
  for (const [name, value] of Object.entries(selectedGroupCue)) {
    const channels = value.match(/[\d.]+/g)?.slice(0, 3).map(Number) ?? [];
    assert.equal(channels.length, 3, `selected Paint Group ${name} is a computed RGB colour`);
    assert.ok(Math.max(...channels) - Math.min(...channels) <= 2, `selected Paint Group ${name} remains neutral rather than blue (${value})`);
  }
  const groupBulkPanel = page.getByTestId("bulk-selection-panel");
  await groupBulkPanel.getByTestId("copy-paint-group-style-button").click();
  const groupStyleReview = groupBulkPanel.getByTestId("copy-paint-group-style-review");
  await groupStyleReview.waitFor();
  assert.equal(await groupStyleReview.getAttribute("data-eligible"), "1");
  assert.match(await groupStyleReview.innerText(), /Target group/, "review identifies the destination group");
  const targetPartTintBeforeCopy = design.draft_recipe.part_colours?.["1"];
  await groupBulkPanel.getByTestId("apply-copy-paint-group-style").click();
  await waitForMockDraft(() => design.draft_recipe.paint_groups.find(group => group.id === "group-target")?.colour_hex === "#AA3311", "paint-group style-copy autosave");
  const copiedTargetGroup = design.draft_recipe.paint_groups.find(group => group.id === "group-target");
  assert.equal(copiedTargetGroup.name, "Target group");
  assert.deepEqual(copiedTargetGroup.members, [{ kind: "part", id: "1" }, { kind: "layer", id: "group-layer-target" }]);
  assert.equal(copiedTargetGroup.gradient, undefined, "copied fill replaces the target group gradient");
  assert.equal(design.draft_recipe.part_colours?.["1"], undefined, "group fill clears member-level part tint");
  await page.getByTestId("undo").click();
  await waitForMockDraft(() => design.draft_recipe.paint_groups.find(group => group.id === "group-target")?.gradient?.from === "#000000", "paint-group style-copy Undo autosave");
  assert.equal(design.draft_recipe.part_colours?.["1"], targetPartTintBeforeCopy, "Undo restores the member tint cleared by group fill");
  await page.getByTestId("redo").click();
  await waitForMockDraft(() => design.draft_recipe.paint_groups.find(group => group.id === "group-target")?.colour_hex === "#AA3311", "paint-group style-copy Redo autosave");
  assert.equal(design.draft_recipe.part_colours?.["1"], undefined, "Redo reapplies group precedence and clears the member tint");

  // Official assignment expands to the selected groups' part and layer members.
  await groupBulkPanel.getByTestId("bulk-pick-finish").click();
  await page.getByTestId("bulk-finish-picker").getByTestId("finish-swatch").click();
  await groupBulkPanel.getByTestId("bulk-preview-finish").click();
  const officialGroupReview = groupBulkPanel.getByTestId("bulk-finish-review");
  await officialGroupReview.waitFor();
  assert.equal(await officialGroupReview.getAttribute("data-eligible"), "2", "finish review counts selected eligible groups");
  await page.getByTestId("bulk-group-official-finish-hint").waitFor();
  assert.match(await officialGroupReview.innerText(), /Target group/);
  await groupBulkPanel.getByTestId("bulk-apply-finish").click();
  await waitForMockDraft(() => [0, 1].every(index => design.draft_recipe.zones.find(zone => zone.method === "groups" && zone.groups?.[0] === index)?.appearance.finish_id === officialPaintFinish.id), "official Paint Group member finish autosave");
  assert.equal(design.draft_recipe.zones.find(zone => zone.method === "groups" && zone.groups?.[0] === 0)?.appearance.finish_id, officialPaintFinish.id, "official finish reaches the source group part");
  assert.equal(design.draft_recipe.zones.find(zone => zone.method === "groups" && zone.groups?.[0] === 1)?.appearance.finish_id, officialPaintFinish.id, "official finish reaches the part member");
  assert.ok(["group-layer-source", "group-layer-target"].every(id => design.draft_recipe.layers.find(layer => layer.id === id)?.appearance.finish_id === officialPaintFinish.id), "official finish reaches both grouped artwork layers");
  assert.ok(design.draft_recipe.paint_groups.every(group => group.gradient === undefined && group.colour_hex === undefined), "official member finishes replace the selected groups' prior fills");

  // The same material-gradient controls expand both selected groups in saved
  // member order and apply discrete values through the part and layer recipe paths.
  await groupBulkPanel.getByTestId("bulk-preview-scoped-gradient").click();
  const groupGradientReview = groupBulkPanel.getByTestId("bulk-scoped-gradient-review");
  await groupGradientReview.waitFor();
  assert.equal(await groupGradientReview.getAttribute("data-eligible"), "4");
  await page.screenshot({ path: `${evidence}/paint-group-material-gradient-review-1440x900.png`, animations: "disabled" });
  if (process.env.G1_STOP_AFTER_GROUP_REVIEW === "1") {
    assert.deepEqual(errors, [], `browser errors: ${errors.join(" | ")}`);
    console.log(JSON.stringify({ selectedGroupCue, selectedPaintGroups: 2, gradientReviewTargets: 4, browserErrors: 0, screenshot: `${evidence}/paint-group-material-gradient-review-1440x900.png` }, null, 2));
    await browser.close();
    process.exit(0);
  }
  await groupBulkPanel.getByTestId("bulk-apply-scoped-gradient").click();
  await waitForMockDraft(() => [0, 1].every(index => design.draft_recipe.zones.find(zone => zone.method === "groups" && zone.groups?.[0] === index)?.appearance.roughness_override !== undefined)
    && ["group-layer-source", "group-layer-target"].every(id => design.draft_recipe.layers.find(layer => layer.id === id)?.appearance.roughness_override !== undefined), "Paint Group member roughness gradient autosave");
  const targetGroupPart = design.draft_recipe.zones.find(zone => zone.method === "groups" && zone.groups?.[0] === 1).appearance;
  const sourceGroupPart = design.draft_recipe.zones.find(zone => zone.method === "groups" && zone.groups?.[0] === 0).appearance;
  assert.equal(targetGroupPart.roughness_override, 0.2);
  assert.ok(Math.abs(sourceGroupPart.roughness_override - 0.6) < 1e-12);
  assert.equal(targetGroupPart.finish_id, null);
  assert.equal(targetGroupPart.source_finish_id, officialPaintFinish.id);
  assert.equal(design.draft_recipe.layers.find(layer => layer.id === "group-layer-target").appearance.finish_id, null);
  assert.equal(design.draft_recipe.layers.find(layer => layer.id === "group-layer-target").appearance.source_finish_id, officialPaintFinish.id);
  await page.getByTestId("undo").click();
  await waitForMockDraft(() => design.draft_recipe.zones.filter(zone => zone.method === "groups" && [0, 1].includes(zone.groups?.[0])).every(zone => zone.appearance.finish_id === officialPaintFinish.id), "Paint Group member gradient Undo autosave");
  assert.equal(design.draft_recipe.layers.find(layer => layer.id === "group-layer-target").appearance.finish_id, officialPaintFinish.id, "Undo restores official layer finish identity");
  await page.getByTestId("redo").click();
  await waitForMockDraft(() => design.draft_recipe.zones.find(zone => zone.method === "groups" && zone.groups?.[0] === 1)?.appearance.roughness_override === 0.2, "Paint Group member gradient Redo autosave");

  await groupBulkPanel.getByTestId("bulk-custom-colour-open").click();
  await groupBulkPanel.getByTestId("custom-hex").fill("#AABBCC");
  await groupBulkPanel.getByTestId("custom-apply").click();
  await groupBulkPanel.getByTestId("bulk-preview-custom-colour").click();
  const groupReview = groupBulkPanel.getByTestId("bulk-custom-colour-review");
  await groupReview.waitFor();
  assert.equal(await groupReview.getAttribute("data-eligible"), "2");
  await groupReview.getByTestId("bulk-group-colour-hint").waitFor();
  await groupBulkPanel.getByTestId("bulk-apply-custom-colour").click();
  await waitForMockDraft(() => design.draft_recipe.paint_groups.every(group => group.colour_hex === "#AABBCC") && !design.draft_recipe.part_colours, "paint-group custom colour autosave");

  await page.getByTestId("output-toggle").click();
  await page.getByTestId("versions-section").waitFor();
  await page.getByTestId("version-label-input").fill("Copied layer style");
  await page.getByTestId("version-save").click();
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="version-row"]').length === 2, null, { timeout: 30000 });
  const copiedVersion = [...versionRows.values()].find(row => row.label === "Copied layer style");
  assert.ok(copiedVersion, "named save is stored by the mocked version endpoint");
  const savedVersionTarget = copiedVersion.recipe.layers.find(layer => layer.id === "copy-target");
  assert.equal(savedVersionTarget.appearance.custom.hex, "#B87333");
  assert.equal(savedVersionTarget.content.value, "B");
  assert.ok(copiedVersion.recipe.paint_groups.every(group => group.colour_hex === "#AABBCC"), "named version saves both group colours");
  assert.equal(copiedVersion.recipe.zones.find(zone => zone.method === "groups" && zone.groups?.[0] === 1)?.appearance.roughness_override, 0.2, "named version saves the part member material gradient");
  assert.equal(copiedVersion.recipe.layers.find(layer => layer.id === "group-layer-target")?.appearance.roughness_override, 0.4, "named version saves the layer member material gradient");
  // Emulate a later draft state, then use the real version reload control.
  design.draft_recipe = versionRecipe;
  const copiedRow = page.locator(`[data-testid="version-row"][data-version-id="${copiedVersion.id}"]`);
  await copiedRow.getByTestId("version-reload").click();
  await waitForMockDraft(() => design.draft_recipe.layers.find(layer => layer.id === "copy-target")?.appearance.custom.hex === "#B87333", "named version reload autosave");
  await waitForMockDraft(() => design.draft_recipe.source_version_id === copiedVersion.id, "named version model binding autosave");
  const reloadedTarget = design.draft_recipe.layers.find(layer => layer.id === "copy-target");
  assert.equal(reloadedTarget.appearance.custom.hex, "#B87333", "named-version reload restores copied target appearance");
  assert.equal(reloadedTarget.opacity, 0.42);
  assert.equal(reloadedTarget.content.value, "B");
  assert.equal(design.draft_recipe.part_colours, undefined, "named-version reload preserves group precedence over former member tints");
  assert.equal(design.draft_recipe.zones.find(zone => zone.id === "zone-target").appearance.colour_hex, "#B87333", "named-version reload restores copied zone appearance");
  assert.ok(design.draft_recipe.paint_groups.every(group => group.colour_hex === "#AABBCC"), "named-version reload restores group colours");
  assert.equal(design.draft_recipe.zones.find(zone => zone.method === "groups" && zone.groups?.[0] === 1)?.appearance.roughness_override, 0.2, "named-version reload restores the grouped part material value");
  assert.equal(design.draft_recipe.layers.find(layer => layer.id === "group-layer-target")?.appearance.roughness_override, 0.4, "named-version reload restores the grouped layer material value");
  const clearCopiedStyle = page.getByTestId("clear-copied-style");
  if (await clearCopiedStyle.count()) await clearCopiedStyle.click();
  const clearSelection = page.getByTestId("clear-multi-selection");
  if (await clearSelection.count()) await clearSelection.click();
  await page.screenshot({ path: `${evidence}/copied-layer-style-reloaded.png`, animations: "disabled" });

  await page.screenshot({ path: `${evidence}/restored-version.png`, animations: "disabled" });

  await page.getByTestId("document-designs-link").click();
  await page.waitForURL("**/designer-studio/designs", { timeout: 20000 });
  await page.goBack({ waitUntil: "domcontentloaded" });
  await page.waitForURL(`**/designer-studio/editor/${designId}`, { timeout: 20000 });
  assert.equal(design.draft_recipe.source_version_id, copiedVersion.id, "navigation preserves the pinned model revision");
  viewport = page.getByTestId("editor-viewport");
  await viewport.locator("canvas").first().waitFor({ timeout: 30000 });
  assert.ok(requests.filter(item => item.path.endsWith("/product-models/history/model.obj")).length >= 2, "navigating away and back revalidates and reloads historical model bytes");

  await page.reload({ waitUntil: "domcontentloaded" });
  assert.equal(design.draft_recipe.source_version_id, copiedVersion.id, "reload begins from the persisted pinned revision");
  await page.getByTestId("editor-viewport").locator("canvas").first().waitFor({ timeout: 30000 });

  // Force the immutable dependency bytes to be fetched again so the mismatch
  // fixture cannot be hidden by Chromium's HTTP cache.
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Network.clearBrowserCache");
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  const sidecarReadsBeforeMutation = requests.filter(item => item.path.endsWith("/product-models/history/texture.png")).length;
  corruptHistoricalModel = true;
  await page.reload({ waitUntil: "domcontentloaded" });
  try {
    await page.getByRole("heading", { name: "Saved version unavailable" }).waitFor({ timeout: 30000 });
  } catch (error) {
    const body = (await page.locator("body").innerText()).slice(0, 2000);
    const sidecarReadsAfterMutation = requests.filter(item => item.path.endsWith("/product-models/history/texture.png")).length;
    throw new Error(`Historical sidecar mismatch was not rejected. Reads before=${sidecarReadsBeforeMutation}, after=${sidecarReadsAfterMutation}; sourceVersionId=${design.draft_recipe.source_version_id ?? "<missing>"}; currentVersionId=${design.current_version_id ?? "<missing>"}; page=${JSON.stringify(body)}; cause=${error instanceof Error ? error.message : String(error)}`);
  }
  assert.ok(requests.filter(item => item.path.endsWith("/product-models/history/texture.png")).length > sidecarReadsBeforeMutation, "the historical sidecar is fetched again after the cache is disabled");
  assert.equal(await page.getByTestId("editor-viewport").count(), 0, "unverified historical bytes do not render a fallback product model");
  await page.screenshot({ path: `${evidence}/unavailable-version.png`, animations: "disabled" });
  const liveModelRequest = page.waitForRequest(request => new URL(request.url()).pathname.endsWith("/product-models/current/model.obj"), { timeout: 20000 });
  await page.getByRole("button", { name: "Open with current product" }).click();
  await liveModelRequest;
  await page.getByTestId("editor-viewport").waitFor({ timeout: 30000 });
  await page.getByTestId("editor-viewport").locator("canvas").first().waitFor({ timeout: 30000 });
  await page.waitForFunction(() => document.querySelector('[data-testid="editor-viewport"]')?.getAttribute("data-model-mesh-total") === "2");
  assert.equal(design.draft_recipe.source_version_id, undefined, "explicit fallback removes the source version from the autosaved draft");
  assert.ok(requests.some(item => item.method === "PATCH" && item.path.endsWith("/designs")), "the explicit fallback persists through the draft update path");
  assert.ok(requests.some(item => item.path.endsWith("/product-models/current/model.obj")), "the live model is requested only after the explicit fallback");
  assert.deepEqual(errors, [], `browser errors: ${errors.join(" | ")}`);
  console.log(JSON.stringify({ selectedPaintGroupExport: true, selectedExportObjectCount: selectedObjectNames.length, fullExportObjectCount: allObjectNames.length, groupMtlIncluded: true, layerStyleCopy: true, partStyleCopy: true, zoneStyleCopy: true, paintGroupStyleCopy: true, paintGroupUndoRedo: true, paintGroupOfficialFinish: true, paintGroupMaterialGradient: true, paintGroupMaterialGradientUndoRedo: true, paintGroupShiftRange: true, paintGroupCustomColour: true, unselectedTargetsUnchanged: true, namedVersionSaveAndReload: true, targetTextAndPlacementPreserved: true, zoneGeometryPreserved: true, groupMemberOverridesCleared: true, restoredHistoricalPath: modelPath, verifiedSidecars: ["materials.mtl", "texture.png"], reloadRevalidatedHash: true, mismatchFailsClosed: true, explicitFallbackClearsPointer: true, browserErrors: 0, backend: "fully mocked; no database or Storage writes", evidence }, null, 2));
} finally {
  await browser.close();
}
