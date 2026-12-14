import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";

const migrationPath = "supabase/migrations/20260903170000_catalogue_data_m2.sql";
const cataloguePath = "src/features/editor/pages/calibrationCatalogue.ts";
const outputPath = "src/features/editor/pages/calibrationAxes.ts";

function splitSqlValues(tuple) {
  const values = [];
  let start = 0;
  let depth = 0;
  let quoted = false;
  for (let i = 0; i < tuple.length; i += 1) {
    const char = tuple[i];
    if (char === "'") {
      if (quoted && tuple[i + 1] === "'") { i += 1; continue; }
      quoted = !quoted;
    } else if (!quoted && char === "(") depth += 1;
    else if (!quoted && char === ")") depth -= 1;
    else if (!quoted && depth === 0 && char === ",") {
      values.push(tuple.slice(start, i).trim());
      start = i + 1;
    }
  }
  values.push(tuple.slice(start).trim());
  return values;
}

function readOuterTuple(source, start) {
  let depth = 0;
  let quoted = false;
  for (let i = start; i < source.length; i += 1) {
    const char = source[i];
    if (char === "'") {
      if (quoted && source[i + 1] === "'") { i += 1; continue; }
      quoted = !quoted;
    } else if (!quoted && char === "(") depth += 1;
    else if (!quoted && char === ")") {
      depth -= 1;
      if (depth === 0) return source.slice(start + 1, i);
    }
  }
  throw new Error("Unterminated finish seed tuple");
}

function valueOf(raw) {
  if (raw === "null") return null;
  if (raw === "true") return true;
  if (raw === "false") return false;
  if (raw.startsWith("'")) return raw.slice(1, -1).replaceAll("''", "'");
  if (/^-?\d+(?:\.\d+)?$/.test(raw)) return Number(raw);
  const lookup = raw.match(/where code='([^']+)'/);
  if (lookup) return lookup[1];
  throw new Error(`Unexpected finish seed expression: ${raw}`);
}

const migration = await readFile(migrationPath, "utf8");
const finishes = new Map();
for (const line of migration.split(/\r?\n/)) {
  const match = line.match(/^insert into public\.finishes \(([^)]+)\) values /);
  if (!match) continue;
  const tupleStart = line.indexOf("(", match[0].length - 1);
  const columns = match[1].split(",").map(column => column.trim());
  const values = splitSqlValues(readOuterTuple(line, tupleStart));
  assert.equal(columns.length, values.length, "finish seed columns and values align");
  const record = Object.fromEntries(columns.map((column, index) => [column, valueOf(values[index])]));
  const code = record.cyc_code;
  const axes = Object.fromEntries([
    ["process", record.process_id], ["base_family", record.base_family_id], ["surface", record.surface_id],
    ["tone", record.tone_id], ["effect", record.effect_id], ["tint", record.tint_id],
    ["coating", record.coating_id], ["pattern", record.pattern_id],
  ]);
  finishes.set(code, Object.fromEntries(Object.entries(axes).filter(([, value]) => value !== undefined)));
}

const catalogueSource = await readFile(cataloguePath, "utf8");
const catalogueStart = catalogueSource.indexOf("export const calibrationCatalogue = ") + "export const calibrationCatalogue = ".length;
const catalogueEnd = catalogueSource.indexOf(";", catalogueStart);
assert.ok(catalogueStart >= 0 && catalogueEnd > catalogueStart, "static chart catalogue found");
const catalogue = JSON.parse(catalogueSource.slice(catalogueStart, catalogueEnd).replace(/\s+as const(?: satisfies readonly CalibrationFinish\[\])?$/, ""));
assert.equal(finishes.size, 135, "the source migration contains all 135 factory records");
assert.equal(catalogue.length, 135, "the calibration chart contains all 135 factory records");
assert.deepEqual([...finishes.keys()].sort(), catalogue.map(row => row.code).sort(), "migration and chart record identities agree");
for (const row of catalogue) assert.ok(finishes.has(row.code), `missing taxonomy for ${row.code}`);

await writeFile(outputPath, `// Generated from ${migrationPath}; factory identities and axes remain source-controlled there.\nexport const CALIBRATION_AXES = ${JSON.stringify(Object.fromEntries(finishes), null, 2)} as const;\n`);
console.log(`Wrote ${finishes.size} factory classifications to ${outputPath}`);
