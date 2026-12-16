import { useI18n } from "@/features/i18n/I18nProvider";
import type { ZoneDraft } from "../../lib/recipe";
import { useEditorStore } from "../../store/useEditorStore";

const presets = [
  [undefined, undefined, "Flat", "平面"],
  ["emboss", undefined, "Emboss", "凸面"],
  ["deboss", undefined, "Deboss", "凹面"],
  ["split", undefined, "Split ±", "半凹半凸"],
  ["deboss", "emboss", "Inset + raised type", "凹底凸字"],
  ["emboss", "deboss", "Raised + inset type", "凸底凹字"],
] as const;

export function ZonePresets({ zone, creating = false }: { zone: ZoneDraft; creating?: boolean }) {
  const en = useI18n().language === "en";
  const layers = useEditorStore(s => s.recipe.layers);
  const texts = layers.filter(l => l.visible && l.content.type === "text" && l.content.value.trim());
  const action = zone.textAction;
  if (zone.method !== "plane") return null;
  const { updateZone, commit } = useEditorStore.getState();
  return <fieldset className="space-y-2">
    <legend className="text-xs font-medium">{en ? "Relief preview" : "凹凸預覽"}</legend>
    <div className={creating ? "grid grid-cols-3 gap-1" : "grid grid-cols-2 gap-1"}>
      {presets.map(([base, type, english, chinese], index) => {
        if (!creating && type) return null;
        const active = zone.reliefPreview === base && action?.type === type;
        const inset = base === "deboss" || base === "split";
        return <button type="button" key={english} data-testid={"zone-preset-" + index} aria-pressed={active}
          className={"rounded border p-1 text-[11px] leading-tight " + (active ? "border-foreground bg-secondary font-medium" : "border-border hover:bg-secondary")}
          onClick={() => {
            const initialBlue = creating && base && zone.appearance.colour_hex === "#3B82F6";
            updateZone(zone.id, {
              reliefPreview: base,
              ...(creating ? { textAction: type ? { type, id: action?.id ?? "" } : undefined } : {}),
              ...(initialBlue ? { appearance: { mode: "plated", finish_id: null, custom: null } } : {}),
            });
            if (!creating) commit();
          }}>
          <span aria-hidden className="mb-1 block overflow-hidden rounded-sm bg-gradient-to-br from-[#f2e2cc] to-[#a58664] py-2">
            <span className="mx-auto block w-4/5 rounded-sm text-base font-bold leading-6" style={{
              background: base === "split" ? "linear-gradient(#95795b 46%,#584231 49%,#ffefd6 53%,#cfb289 62%)" : inset ? "#b0987b" : "transparent",
              boxShadow: !base ? "none" : inset ? "inset 1px 2px 3px #604a33,0 1px 1px #fff5df" : "0 2px 3px #71543a,inset 1px 1px 1px #fff7dd",
              color: type === "emboss" ? "#ecd4b3" : "#966f4a",
              textShadow: type === "emboss" ? "1px 2px 2px #4b3723" : "0 1px 1px white",
            }}>{type ? "A" : " "}</span>
          </span>{en ? english : chinese}
        </button>;
      })}
    </div>
    {action && <select className="w-full border bg-background p-2 text-xs" data-testid="zone-text-target" aria-label={en ? "Text layer" : "文字層"}
      value={action.id} onChange={e => updateZone(zone.id, { textAction: { ...action, id: e.target.value } })}>
      <option value="">{texts.length ? (en ? "Select text layer" : "選擇文字層") : (en ? "Add text first" : "請先新增文字")}</option>
      {texts.map(l => <option key={l.id} value={l.id}>{l.content.type === "text" && l.content.value}</option>)}
    </select>}
    {zone.reliefPreview && <p className="text-[11px] text-muted-foreground">{en ? "Surface shading only." : "底面為光影示意。"}{action && (en ? " Applies to the entire text layer." : "文字效果套用至整層。")}</p>}
  </fieldset>;
}
