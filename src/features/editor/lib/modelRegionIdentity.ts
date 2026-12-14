/**
 * Revision-scoped identity primitives for a model region.
 *
 * This module is deliberately not connected to DraftRecipe or the Editor store
 * yet. Persistent use must land together with the approved asset-revision and
 * legacy-replay adapter contract in WIN-CYC-A02-A02B-CONTRACT.md.
 */

export type ModelRegionLocator =
  | { kind: "glb-primitive"; nodePath: number[]; primitiveIndex: number; materialSlot: number; sourceFaceRuns: number[] }
  | { kind: "obj-material-region"; objectPath: number[]; groupPath: number[]; regionIndex: number; sourceFaceRuns: number[] }
  | { kind: "stl-component"; geometryFingerprint: string; duplicateOrdinal: number; sourceFaceRuns: number[] };

export interface ModelRegionIdentityInput {
  assetRevisionId: string;
  topologyVersion: string;
  locator: ModelRegionLocator;
}

export interface LegacyRegionAlias {
  legacyIndex: number;
  regionId: string;
  sourceFaceRuns: number[];
}

export interface LegacyMapResult<T> {
  values: Record<string, T>;
  unmappedLegacyIndices: number[];
  conflicts: Array<{ regionId: string; legacyIndices: number[] }>;
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
    return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${stableJson(item)}`).join(",")}}`;
  }
  const serialized = JSON.stringify(value);
  return serialized === undefined ? "null" : serialized;
}

function isNonNegativeInteger(value: number) {
  return Number.isSafeInteger(value) && value >= 0;
}

function assertIndexPath(path: number[], label: string) {
  if (!Array.isArray(path) || path.some((part) => !isNonNegativeInteger(part))) {
    throw new TypeError(`${label} must contain only non-negative safe integers`);
  }
}

function assertSourceFaceRuns(runs: number[]) {
  if (!Array.isArray(runs) || runs.length < 2 || runs.length % 2 !== 0) {
    throw new TypeError("sourceFaceRuns must contain one or more [start, length] pairs");
  }
  let previousEnd = -1;
  for (let index = 0; index < runs.length; index += 2) {
    const [start, length] = [runs[index], runs[index + 1]];
    const end = start + length;
    if (!isNonNegativeInteger(start) || !isNonNegativeInteger(length) || length === 0 || !Number.isSafeInteger(end) || start <= previousEnd) {
      throw new TypeError("sourceFaceRuns must be canonical, sorted, disjoint, non-empty safe-integer ranges");
    }
    previousEnd = end;
  }
}

function canonicalLocator(locator: ModelRegionLocator): unknown[] {
  if (!locator || typeof locator !== "object") throw new TypeError("A model region locator is required");
  assertSourceFaceRuns(locator.sourceFaceRuns);

  switch (locator.kind) {
    case "glb-primitive":
      assertIndexPath(locator.nodePath, "GLB nodePath");
      if (!isNonNegativeInteger(locator.primitiveIndex) || !isNonNegativeInteger(locator.materialSlot)) {
        throw new TypeError("GLB primitive and material slot must be non-negative safe integers");
      }
      return [locator.kind, locator.nodePath, locator.primitiveIndex, locator.materialSlot, locator.sourceFaceRuns];
    case "obj-material-region":
      assertIndexPath(locator.objectPath, "OBJ objectPath");
      assertIndexPath(locator.groupPath, "OBJ groupPath");
      if (!isNonNegativeInteger(locator.regionIndex)) throw new TypeError("OBJ regionIndex must be a non-negative safe integer");
      return [locator.kind, locator.objectPath, locator.groupPath, locator.regionIndex, locator.sourceFaceRuns];
    case "stl-component":
      if (!locator.geometryFingerprint.trim() || !isNonNegativeInteger(locator.duplicateOrdinal)) {
        throw new TypeError("STL components require a geometry fingerprint and deterministic duplicate ordinal");
      }
      return [locator.kind, locator.geometryFingerprint, locator.duplicateOrdinal, locator.sourceFaceRuns];
    default:
      throw new TypeError("Unsupported model region locator kind");
  }
}

/**
 * Produce the same opaque ID for the same immutable revision/topology/source
 * locator. Display names and material labels are intentionally not accepted.
 */
export async function modelRegionId(input: ModelRegionIdentityInput): Promise<string> {
  if (!input || typeof input.assetRevisionId !== "string" || !input.assetRevisionId.trim()) {
    throw new TypeError("assetRevisionId is required");
  }
  if (typeof input.topologyVersion !== "string" || !input.topologyVersion.trim()) {
    throw new TypeError("topologyVersion is required");
  }
  const canonical = JSON.stringify(["wincyc-region", 1, input.assetRevisionId, input.topologyVersion, canonicalLocator(input.locator)]);
  const cryptoApi = globalThis.crypto?.subtle;
  if (!cryptoApi) throw new Error("Web Crypto SHA-256 is required for model region identity");
  const digest = await cryptoApi.digest("SHA-256", new TextEncoder().encode(canonical));
  const hex = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `region-v1:${hex}`;
}

/**
 * Adapt a single legacy index-keyed recipe map without silently resolving
 * many-to-one conflicts. Conflicting regions are omitted and reported.
 */
export function mapLegacyIndexValues<T>(
  valuesByLegacyIndex: Record<string, T> | undefined,
  aliases: readonly LegacyRegionAlias[],
): LegacyMapResult<T> {
  const aliasByIndex = new Map<number, LegacyRegionAlias>();
  for (const alias of aliases) {
    if (!isNonNegativeInteger(alias.legacyIndex) || !/^region-v1:[a-f0-9]{64}$/.test(alias.regionId)) {
      throw new TypeError("Legacy region aliases require a valid index and versioned region ID");
    }
    assertSourceFaceRuns(alias.sourceFaceRuns);
    if (aliasByIndex.has(alias.legacyIndex)) throw new TypeError(`Duplicate legacy index alias: ${alias.legacyIndex}`);
    aliasByIndex.set(alias.legacyIndex, alias);
  }

  const values: Record<string, T> = {};
  const unmappedLegacyIndices: number[] = [];
  const contributions = new Map<string, Array<{ index: number; value: T }>>();
  for (const [rawIndex, value] of Object.entries(valuesByLegacyIndex ?? {})) {
    if (!/^(0|[1-9]\d*)$/.test(rawIndex)) throw new TypeError(`Invalid legacy part index: ${rawIndex}`);
    const legacyIndex = Number(rawIndex);
    if (!isNonNegativeInteger(legacyIndex)) throw new TypeError(`Invalid legacy part index: ${rawIndex}`);
    const alias = aliasByIndex.get(legacyIndex);
    if (!alias) {
      unmappedLegacyIndices.push(legacyIndex);
      continue;
    }
    const entries = contributions.get(alias.regionId) ?? [];
    entries.push({ index: legacyIndex, value });
    contributions.set(alias.regionId, entries);
  }

  const conflicts: LegacyMapResult<T>["conflicts"] = [];
  for (const [regionId, entries] of contributions) {
    const canonicalValues = new Set(entries.map(({ value }) => stableJson(value)));
    if (canonicalValues.size > 1) {
      conflicts.push({ regionId, legacyIndices: entries.map(({ index }) => index).sort((a, b) => a - b) });
      continue;
    }
    values[regionId] = entries[0].value;
  }
  return {
    values,
    unmappedLegacyIndices: unmappedLegacyIndices.sort((a, b) => a - b),
    conflicts: conflicts.sort((a, b) => a.regionId.localeCompare(b.regionId)),
  };
}
