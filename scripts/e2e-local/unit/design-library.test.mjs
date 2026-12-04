import test from "node:test";
import assert from "node:assert/strict";
import { filterVisibleDesigns } from "../../../src/features/editor/lib/designLibrary.ts";

const designs = [
  { id: "a", name: "Navy Button", product: { slug: "button", name: "Shank Button", item_code: "BTN-01" } },
  { id: "b", name: "Leather Tab", product: { slug: "tab", name: "Leather Tab", item_code: "TR-02" } },
  { id: "c", name: "Zip Pull", product: null },
];

test("saved design search matches design name, product name and item code", () => {
  assert.deepEqual(filterVisibleDesigns(designs, "navy").map((row) => row.id), ["a"]);
  assert.deepEqual(filterVisibleDesigns(designs, "leather").map((row) => row.id), ["b"]);
  assert.deepEqual(filterVisibleDesigns(designs, "btn-01").map((row) => row.id), ["a"]);
});

test("saved design search is case-insensitive, trims whitespace and preserves recent order", () => {
  assert.deepEqual(filterVisibleDesigns(designs, "  SHANK ").map((row) => row.id), ["a"]);
  assert.deepEqual(filterVisibleDesigns(designs, "").map((row) => row.id), ["a", "b", "c"]);
});

test("saved design search caps the in-editor recent list without changing result order", () => {
  const rows = Array.from({ length: 30 }, (_, index) => ({ id: String(index), name: `Design ${index}`, product: null }));
  assert.deepEqual(filterVisibleDesigns(rows, "", 20).map((row) => row.id), Array.from({ length: 20 }, (_, index) => String(index)));
});
