import { supabase } from "@/integrations/supabase/client";
import { readStructure } from "../../editor/hooks/useStructure";
import { loadDisplay, type DisplayModel } from "../../editor/lib/displayGeometry";
import { displayLayers } from "../../editor/lib/displayLayers";
import { describeParts, matchPattern, type Pattern } from "../../editor/lib/structureProfile";
import type { StructureGroup } from "../../editor/lib/structureLayout";

export type BatchModel = DisplayModel & { private?: boolean };
type Template = { id: string; label: string; category: string; parts: number; source_key: string };
export type Result =
  | {
      status:
        | "saved"
        | "header"
        | "points"
        | "missing"
        | "none"
        | "mismatch"
        | "multiple"
        | "error"
        | "conflict"
        | "applied";
    }
  | { status: "ready"; template: Template; layout: StructureGroup[]; revision: number };

export async function inspectStructure(
  m: BatchModel,
  templates: Template[],
  signal: AbortSignal,
): Promise<Result> {
  if (m.missing) return { status: "header" };
  if (m.points.length) return { status: "points" };
  if (!m.layers.length || m.layers.some((n) => n <= 0) || m.layers.reduce((s, n) => s + n, 0) !== m.faces)
    return { status: "missing" };
  const current = await readStructure(m.key, m.layers.length, signal);
  if (current.revision > 0) return { status: "saved" };
  const candidates = templates.filter((t) => t.parts === m.layers.length && t.category === m.category);
  if (!candidates.length) return { status: "none" };
  const parts = await loadDisplay(m, signal, () => {});
  try {
    const meshes = displayLayers(parts, m.layers, m.points).children as import("three").Mesh[];
    const profile = describeParts(meshes);
    meshes.forEach((mesh) => mesh.geometry.dispose());
    const material = meshes[0].material;
    if (!Array.isArray(material)) material.dispose();
    let result: Result = { status: "mismatch" };
    for (let i = 0; i < candidates.length; i += 4) {
      const batch = candidates.slice(i, i + 4);
      const { error, data } = await supabase
        .from("structure_templates")
        .select("id,layout,profile")
        .in(
          "id",
          batch.map((t) => t.id),
        )
        .abortSignal(signal);
      if (error || data.length !== batch.length) throw Error("Template changed");
      for (const row of data) {
        const template = batch.find((t) => t.id === row.id)!;
        const layout = matchPattern(row as unknown as Pattern, profile, m.key === template.source_key);
        if (!layout) continue;
        if (result.status === "ready") return { status: "multiple" };
        result = { status: "ready", template, layout, revision: current.revision };
      }
    }
    return result;
  } finally {
    parts.forEach((g) => g.dispose());
  }
}

export async function applyStructure(
  m: BatchModel,
  result: Extract<Result, { status: "ready" }>,
): Promise<Result> {
  const { error, data } = await supabase.rpc("apply_structure_template", {
    k: m.key,
    parts: m.layers.length,
    expected: result.revision,
    layout: result.layout,
    template_id: result.template.id,
    category_name: m.category,
    private_model: !!m.private,
  });
  return { status: error?.message.includes("changed") ? "conflict" : error || !data ? "error" : "applied" };
}

export async function templates() {
  const rows = [];
  for (let i = 0; ; i += 300) {
    const { data, error } = await supabase
      .from("structure_templates")
      .select("id,label,source_key,category,parts")
      .order("label")
      .order("id")
      .range(i, i + 299);
    if (error) throw error;
    rows.push(...data);
    if (data.length < 300) return rows;
  }
}
