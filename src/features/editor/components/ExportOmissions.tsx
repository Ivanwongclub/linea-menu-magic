import { useState } from "react";
import type { Layer } from "../lib/recipe";
import type { PartsReport } from "./EditorModel";
import { partLabel } from "../lib/artworkInspection";
import { partDisplayName } from "../lib/partNames";
import { useEditorStore } from "../store/useEditorStore";
import type { prepareExport } from "../lib/exportScope";

interface Props {
  en: boolean;
  report: PartsReport | null;
  layers: readonly Layer[];
  hidden: Set<number>;
  plan: ReturnType<typeof prepareExport> | null;
}

export function ExportOmissions({ en, report, layers, hidden, plan }: Props) {
  const names = useEditorStore((s) => s.recipe.part_names);
  const [open, setOpen] = useState(false);
  const [limit, setLimit] = useState(40);
  const inspection = report?.inspection;
  const skipped = report?.groups.filter((p) => !plan?.partIds.has(p.index)) ?? [];
  const missing = layers.filter((l) => !plan?.layerIds.has(l.id));
  const total = skipped.length + missing.length;
  if (!total) return null;
  const isHidden = (p: (typeof skipped)[number]) => hidden.has(p.index) || !p.visible;
  const hiddenCount = skipped.filter(isHidden).length + missing.filter((l) => !l.visible).length;
  const reason = (hide: boolean) => (hide ? (en ? "Hidden" : "隱藏") : en ? "Outside scope" : "未納入");
  const item = (key: string, label: string, hide: boolean) => (
    <li key={key} className="flex justify-between gap-2 border-t py-1.5">
      <span className="break-all">{label}</span>
      <span className="shrink-0 text-stone-500">{reason(hide)}</span>
    </li>
  );
  return (
    <div className="border-t bg-white text-xs">
      <button
        type="button"
        data-testid="export-excluded"
        className="flex w-full justify-between px-5 py-2.5 text-teal-900"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <span>
          {en ? "Excluded" : "不匯出"} {total} · {en ? "Hidden" : "已隱藏"} {hiddenCount}
        </span>
        <span>{open ? (en ? "Close −" : "收起 −") : en ? "Details +" : "查看清單 ＋"}</span>
      </button>
      {open && (
        <ul className="max-h-36 overflow-auto px-5" data-testid="export-excluded-list">
          {missing
            .slice(0, limit)
            .map((l) =>
              item(l.id, l.kind === "text" ? l.content.value : "Logo #" + (layers.indexOf(l) + 1), !l.visible),
            )}
          {skipped.slice(0, Math.max(0, limit - missing.length)).map((p) => {
            const i = p.index;
            const label = inspection?.meshes[i]
              ? partLabel(inspection.key, i, inspection.meshes[i], inspection.largest, en)
              : p.name;
            const title = partDisplayName(i, label, names);
            return item(
              "part-" + i,
              /^#\d+(?:\s|$)/.test(title) ? title : "#" + (i + 1) + " " + title,
              isHidden(p),
            );
          })}
          {total > limit && (
            <li>
              <button className="py-2 text-teal-800" onClick={() => setLimit((n) => n + 100)}>
                {en ? "Show more" : "顯示更多"}
              </button>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
