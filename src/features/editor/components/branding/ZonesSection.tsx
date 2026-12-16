import { randomUUID } from "@/lib/uuid";
import { useRef, type PointerEvent } from "react";
import { Layers2, X, Copy, ArrowUp, ArrowDown } from "lucide-react";
import { useI18n } from "@/features/i18n/I18nProvider";
import { cn } from "@/lib/utils";
import { EMPTY_ZONES, selectZones, useEditorStore } from "../../store/useEditorStore";
import { newZone, type Zone } from "../../lib/recipe";
import { MAX_ZONES } from "../../lib/shaderPatch";

/**
 * Add zone (Phase 6b R2), in the dock's Zones section since E2 U5: the three
 * ways to select a surface. Setup is previewed on the model and enters the
 * recipe only after the buyer confirms it.
 */
export function AddZoneButton({ defaultPlaneMm }: { defaultPlaneMm: number }) {
  const { t } = useI18n();
  const startZoneDraft = useEditorStore((s) => s.startZoneDraft);
  const zoneCount = useEditorStore((s) => (s.recipe.zones ?? EMPTY_ZONES).length);
  const ready = useEditorStore(s => !!s.partsReport);

  const add = () => {
    const zone = newZone(randomUUID(), t("editor.zones.defaultName", { n: zoneCount + 1 }), "plane");
    if (zone.plane) zone.plane = { ...zone.plane, at_mm: defaultPlaneMm };
    zone.appearance = { mode: "paint", finish_id: null, custom: null, colour_hex: "#3B82F6" };
    startZoneDraft(zone);
  };

  return (
    <div data-testid="add-zone-group">
        <button type="button" onClick={add} disabled={!ready || zoneCount >= MAX_ZONES}
          data-testid="add-zone"
          className="flex items-center gap-1 text-xs tracking-[0.05em] text-foreground underline-offset-4 hover:underline disabled:opacity-40"
        >
          <Layers2 className="h-3.5 w-3.5" strokeWidth={1.5} />
          {t("editor.zones.add")}
        </button>
    </div>
  );
}

/** The zones on the part, each with the way it was made and what it is made of. */
export function ZoneList() {
  const { t, language } = useI18n();
  const en = language === "en";
  const zones = useEditorStore(selectZones).slice().reverse();
  const rangeAnchor = useRef<string | null>(null);
  const selectRange = useEditorStore(s => s.selectRange);
  // Since E2 U5 this is a section of the dock with a count of its own, so an
  // empty one says what it is empty of rather than leaving a blank box.
  if (zones.length === 0) return <p className="text-xs text-muted-foreground">{t("editor.zones.empty")}</p>;
  return (
    <ul className="space-y-1.5" data-testid="zones">
      {zones.length > 1 && <li className="text-[11px] text-muted-foreground">{en ? "Top zone takes priority" : "上方區域優先"}</li>}
      {zones.map((zone) => (
        <ZoneRow key={zone.id} zone={zone} zones={zones} rangeAnchor={rangeAnchor} selectRange={selectRange} />
      ))}
    </ul>
  );
}

function ZoneRow({ zone, zones, rangeAnchor, selectRange }: { zone: Zone; zones: Zone[]; rangeAnchor: { current: string | null }; selectRange: (range: {kind: "zone"; id: string}[]) => void }) {
  const { t } = useI18n();
  const updateZone = useEditorStore((s) => s.updateZone);
  const removeZone = useEditorStore((s) => s.removeZone);
  const commit = useEditorStore((s) => s.commit);
  const select = useEditorStore((s) => s.select);
  const multiSelection = useEditorStore(s => s.multiSelection);
  const selected = multiSelection.some(item => item.kind === "zone" && item.id === zone.id);
  const en = useI18n().language === "en";
  const drafting = useEditorStore(s => !!s.zoneDraft);
  const ids = selected ? multiSelection.flatMap(item => item.kind === "zone" ? [item.id] : []) : [zone.id];
  const canMove = (step: number) => !drafting && zones.some((z,i) => ids.includes(z.id) && zones[i+step] && !ids.includes(zones[i+step].id));
  const duplicate = () => {
    const base = zone.name + (en ? " copy" : " 副本");
    let name = base;
    for (let i = 2; zones.some(z => z.name === name); i++) name = base + " " + i;
    useEditorStore.getState().addZone({ ...structuredClone(zone), id: randomUUID(), name });
  };
  const selectZone = (event: PointerEvent<HTMLLIElement>) => {
    if ((event.target as HTMLElement).closest("button")) return;
    if (event.shiftKey) {
      const anchor = rangeAnchor.current ?? (useEditorStore.getState().selection?.kind === "zone" ? useEditorStore.getState().selection.id : zone.id);
      const from = zones.findIndex(item => item.id === anchor);
      const to = zones.findIndex(item => item.id === zone.id);
      if (from >= 0 && to >= 0) selectRange(zones.slice(Math.min(from, to), Math.max(from, to) + 1).map(item => ({ kind: "zone" as const, id: item.id })));
      else select({ kind: "zone", id: zone.id }, true);
    } else {
      rangeAnchor.current = zone.id;
      select({ kind: "zone", id: zone.id }, event.metaKey || event.ctrlKey);
    }
  };

  return (
    // Touching the row is selecting it (E2 U1): one selection, so this clears
    // any selected layer or part and the on-model handles with it.
    <li
      className={cn("space-y-1.5 border p-2", selected ? "border-foreground" : "border-border")}
      data-testid="zone-row"
      data-zone-id={zone.id}
      data-method={zone.method}
      data-selected={selected}
      title={t("editor.bulk.multiSelectHint")}
      onPointerDownCapture={selectZone}
    >
      <div className="flex items-center gap-2">
        <input
          data-testid="zone-name"
          value={zone.name}
          aria-label={t("editor.zones.name")}
          onChange={(e) => updateZone(zone.id, { name: e.target.value })}
          onBlur={commit}
          className="min-w-0 flex-1 border-b border-border bg-transparent py-0.5 text-sm tracking-wide text-foreground outline-none focus:border-foreground"
        />
        <span className="shrink-0 text-[10px] uppercase tracking-[0.1em] text-muted-foreground">{zone.method === "plane" ? `${zone.plane?.axis.toUpperCase() ?? "Y"} · ${t("editor.zones.method.plane")}` : t(`editor.zones.method.${zone.method}`)}</span>
        <button
          type="button"
          data-testid="zone-delete"
          aria-label={t("editor.zones.delete")}
          onClick={() => removeZone(zone.id)}
          className="shrink-0 text-muted-foreground hover:text-foreground"
        >
          <X className="h-3.5 w-3.5" strokeWidth={1.5} />
        </button>
      </div>
      <div className="flex items-center gap-1">
        <button type="button" data-testid="zone-copy" disabled={drafting || zones.length >= MAX_ZONES}
          className="mr-auto flex items-center gap-1 rounded px-1 py-1 text-xs hover:bg-secondary disabled:opacity-40"
          onClick={duplicate}>
          <Copy size={14} />{en ? "Copy" : "複製"}
        </button>
        {([-1,1] as const).map(step => <button key={step} type="button" disabled={!canMove(step)}
          data-testid={step < 0 ? "zone-up" : "zone-down"}
          aria-label={step < 0 ? (en ? "Move up" : "上移") : (en ? "Move down" : "下移")}
          className="rounded border p-1.5 hover:bg-secondary disabled:opacity-30"
          onClick={() => useEditorStore.getState().shiftZones(ids, step < 0 ? 1 : -1)}>
          {step < 0 ? <ArrowUp size={14} /> : <ArrowDown size={14} />}
        </button>)}
      </div>
    </li>
  );
}
