import type { Layer } from "./recipe.ts";
import type { Group, Mesh, Object3D } from "three";
import { brandingLayerId } from "./wireframeMeshes.ts";
import {
  createSelectedExportScene,
  EXPORT_EXCLUDE_USER_DATA_KEY,
  EXPORT_PART_ID_USER_DATA_KEY,
  type DesignExportSelection,
} from "./exportScene.ts";

export type ExportScope = "all" | "selection" | "group" | "body" | "branding";
export interface ScopeRequest {
  scope: ExportScope;
  members?: readonly DesignExportSelection[];
  hiddenParts?: ReadonlySet<number>;
  visibleLayers?: ReadonlySet<string>;
}

// Prune before rendering, atlas baking or serialisation. Never merely toggle
// visibility in the output, and never mutate or resample the source buffers.
export function prepareExport(root: Group, request: ScopeRequest) {
  const { scope, members = [], hiddenParts, visibleLayers } = request;
  const restricted = scope === "selection" || scope === "group";
  const zone = scope === "selection" && members.length === 1 && members[0].kind === "zone";
  const wanted = new Set(members.map((m) => m.kind + ":" + m.id));
  const parts = new Set<number>(),
    layers = new Set<string>();
  let triangles = 0;
  function visit(node: Object3D): Object3D | null {
    if (!node.visible || node.userData[EXPORT_EXCLUDE_USER_DATA_KEY]) return null;
    if ((node as Mesh).isMesh) {
      const mesh = node as Mesh;
      const layer = brandingLayerId(node);
      const part = node.userData[EXPORT_PART_ID_USER_DATA_KEY];
      if (layer !== null) {
        if (
          scope === "body" ||
          zone ||
          (visibleLayers && !visibleLayers.has(layer)) ||
          (restricted && !wanted.has("layer:" + layer))
        )
          return null;
      } else {
        if (
          scope === "branding" ||
          hiddenParts?.has(part) ||
          (restricted && !zone && (typeof part !== "number" || !wanted.has("part:" + part)))
        )
          return null;
      }
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      // A stencil opening belongs to its lettering. Keep it until the Pro
      // baker has consumed it, but don't count it as printable geometry.
      if (!mats.some((m) => m.visible)) return null;
      if (mats.every((m) => !m.colorWrite)) {
        if (!layer || !mats.some((m) => m.stencilWrite)) return null;
      } else {
        const count = mesh.geometry.index?.count ?? mesh.geometry.attributes.position?.count ?? 0;
        if (!count) return null;
        triangles += count / 3;
        if (layer !== null) layers.add(layer);
        else parts.add(typeof part === "number" ? part : mesh.id);
      }
      const copy = mesh.clone(false);
      copy.layers.set(0);
      return copy;
    }
    if (node !== root && !node.children.length) return null;
    const copy = node.clone(false);
    for (const child of node.children) {
      const match = visit(child);
      if (match) copy.add(match);
    }
    return copy.children.length ? copy : null;
  }
  let content = visit(root) as Group | null;
  if (content && zone) {
    content = createSelectedExportScene(content, members);
    triangles = 0;
    parts.clear();
    content.traverseVisible((node) => {
      const mesh = node as Mesh;
      if (!mesh.isMesh) return;
      triangles += (mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count) / 3;
      parts.add(mesh.userData[EXPORT_PART_ID_USER_DATA_KEY]);
    });
  }
  content?.updateMatrixWorld(true);
  return { content: triangles ? content : null, triangles, parts: parts.size, layers: layers.size, partIds: parts, layerIds: layers, zone };
}

// Layout groups are independent of paint groups and automatic component sets.
// Never offer a group with no visible members or resurrect hidden artwork.
export function layoutExportChoices(layers: readonly Layer[]) {
  const groups = new Map<string, { id: string; name: string; members: { kind: "layer"; id: string }[] }>();
  for (const layer of layers) {
    const group = layer.layoutGroup;
    if (!layer.visible || !group) continue;
    const id = "layout-" + group.id;
    const row = groups.get(id) ?? { id, name: group.name, members: [] };
    row.members.push({ kind: "layer", id: layer.id });
    groups.set(id, row);
  }
  return [...groups.values()];
}
