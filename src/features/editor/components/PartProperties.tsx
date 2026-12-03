import { Eye, EyeOff } from "lucide-react";
import { useI18n } from "@/features/i18n/I18nProvider";
import { cn } from "@/lib/utils";
import { selectHiddenGroups, selectZones, useEditorStore } from "../store/useEditorStore";
import { partDisplayName } from "../lib/partNames";
import { matchesPart } from "../lib/modelParts";

/**
 * A part of the model, once it is the selection (E2 U6). A part is the file's,
 * not the recipe's: there is nothing to edit about it but whether it is drawn —
 * so this says what it is, how much of the model it is, and which zones cover
 * it, which is the question a catalogue editor actually has.
 */
export function PartProperties({ index, preview = false }: { index: number; preview?: boolean }) {
  const { t } = useI18n();
  const report = useEditorStore((s) => s.partsReport);
  const hidden = useEditorStore(preview ? (s) => s.previewHiddenParts : selectHiddenGroups);
  const zones = useEditorStore(selectZones);
  const toggleHiddenGroup = useEditorStore((s) => s.toggleHiddenGroup);
  const partNames = useEditorStore((s) => s.recipe.part_names);

  const group = report?.groups.find((g) => g.index === index);
  if (!group) return <p className="text-xs text-muted-foreground">{t("editor.parts.empty")}</p>;

  const visible = !matchesPart(group, new Set(hidden));
  const total = report?.totalFaces ?? 0;
  const share = total > 0 ? Math.round((group.faces / total) * 100) : 0;
  const covering = preview ? [] : zones.filter((zone) => zone.method === "groups" && matchesPart(group, new Set(zone.groups)));

  return (
    <div className="space-y-2" data-testid="part-properties" data-index={index} data-visible={visible}>
      <dl className="space-y-1 text-[11px]">
        <div className="flex items-baseline justify-between gap-2">
          <dt className="uppercase tracking-[0.12em] text-muted-foreground">{t("editor.parts.name")}</dt>
          <dd className="min-w-0 truncate text-foreground" data-testid="part-properties-name">
            {partDisplayName(index, group.name, preview ? undefined : partNames, group)}
          </dd>
        </div>
        <div className="flex items-baseline justify-between gap-2">
          <dt className="uppercase tracking-[0.12em] text-muted-foreground">{t("editor.parts.faces")}</dt>
          <dd className="text-foreground" data-testid="part-properties-faces" data-faces={group.faces} data-share={share}>
            {t("editor.parts.faceShare", { count: group.faces, percent: share })}
          </dd>
        </div>
      </dl>

      <button
        type="button"
        data-testid="part-properties-visibility"
        aria-pressed={visible}
        onClick={() => toggleHiddenGroup(index, preview)}
        className={cn(
          "flex w-full items-center justify-center gap-1.5 border px-2 py-1 text-[11px] tracking-[0.05em] transition-colors",
          visible ? "border-border text-foreground hover:border-foreground" : "border-foreground bg-foreground text-background",
        )}
      >
        {visible ? <Eye className="h-3.5 w-3.5" strokeWidth={1.5} /> : <EyeOff className="h-3.5 w-3.5" strokeWidth={1.5} />}
        {t(visible ? "editor.parts.hideThis" : "editor.parts.showThis")}
      </button>

      <p className="text-[11px] text-muted-foreground" data-testid="part-properties-zones" data-count={covering.length}>
        {covering.length > 0 ? t("editor.parts.inZones", { names: covering.map((zone) => zone.name).join(", ") }) : t("editor.parts.noZones")}
      </p>
    </div>
  );
}
