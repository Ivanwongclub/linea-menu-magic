import type { ArtworkStyle } from "../lib/artworkScope";
import { useEffect, useId, useRef, useState } from "react";
import { Lock, LockOpen } from "lucide-react";
import { useI18n } from "@/features/i18n/I18nProvider";
import { normalizeHex } from "../lib/pantone";
import { hexToHsb, hsbToHex } from "../lib/hsb";
import { useEditorStore } from "../store/useEditorStore";
import { colourOverride, gradientOverride, hasColourOverride, isColourLocked } from "../lib/scopedColour";
import { isLogoLayer } from "../lib/recipe";
import { usePublicFinishes } from "../hooks/usePublicFinishes";
import { GradientColourControl } from "./GradientColourControl";
import { ValueSlider } from "./controls/ValueSlider";
import { groupForMember, memberGradientColour, orderedGroupMembers } from "../lib/paintGroups";

/** The model's colour changes independently of its material and surface finish. */
export function ModelColourControl({ originalHex, sourceAppearance, global = false, scope }: { scope?: {label:string; multiple:boolean; canReset:boolean; write:(value:ArtworkStyle)=>void}; originalHex: string | null | undefined; sourceAppearance: boolean; global?: boolean }) {
  const { t } = useI18n();
  const pickerId = useId();
  const recipe = useEditorStore((s) => s.recipe);
  const selection = useEditorStore((s) => s.selection);
  const target = global ? null : selection;
  // The global control stays mounted while selecting: removing it moves the
  // parts list between the two clicks and can put Hide under the pointer.
  const testId = (name: string) => global && selection ? undefined : name;
  const parts = useEditorStore((s) => s.partsReport?.groups);
  const setColourForTarget = useEditorStore((s) => s.setColourForTarget);
  const setGradient = useEditorStore(s => s.setGradientForTarget);
  const setGradientForTarget: typeof setGradient = (item,value) => scope && value
    ? scope.write({gradient:value}) : setGradient(item,value);
  const toggleColourLock = useEditorStore((s) => s.toggleColourLock);
  const locked = !scope?.multiple && isColourLocked(recipe, target);
  const { data: finishes } = usePublicFinishes();
  const setColour = (hex: string | null) => scope ? scope.write({colour:hex}) : setColourForTarget(target, hex);
  const override = colourOverride(recipe, target);
  const canReset = scope?.canReset ?? hasColourOverride(recipe, target);
  const part = target?.kind === "part" ? parts?.find(part => String(part.index) === target.id) : undefined;
  const layer = target?.kind === "layer" ? recipe.layers.find(layer => layer.id === target.id) : undefined;
  const zone = target?.kind === "zone" ? recipe.zones?.find(zone => zone.id === target.id) : undefined;
  const group = target?.kind === "group" ? recipe.paint_groups?.find(group => group.id === target.id) : undefined;
  const parentGroup = groupForMember(recipe, target);
  const parentMemberHex = memberGradientColour(parentGroup, target, recipe.layers);
  const partZone = target?.kind === "part" ? [...(recipe.zones ?? [])].reverse().find(zone => zone.method === "groups" && zone.groups?.length === 1 && String(zone.groups[0]) === target.id) : undefined;
  const appearance = layer?.appearance ?? zone?.appearance ?? partZone?.appearance;
  const gradient = gradientOverride(recipe, target) ?? (!override && !parentMemberHex ? parentGroup?.gradient ?? (!parentGroup?.colour_hex ? appearance?.gradient ?? recipe.base_gradient : undefined) : undefined);
  const ownFinish = appearance?.finish_id ? finishes?.find(finish => finish.id === appearance.finish_id) : null;
  const inherited = recipe.base_colour_hex ?? appearance?.custom?.hex ?? ownFinish?.base_color_hex ?? ownFinish?.hex_approx ?? (sourceAppearance && part ? part.materials?.[0]?.colour : originalHex);
  const name = group?.name ?? part?.name ?? zone?.name ?? (layer ? isLogoLayer(layer) ? t("editor.branding.logoLayer") : layer.content.value || t("editor.branding.emptyLayer") : "");
  const commit = useEditorStore((s) => s.commit);
  const beginDrag = useEditorStore((s) => s.beginDrag);
  const endDrag = useEditorStore((s) => s.endDrag);
  const setBaseOpacity = useEditorStore((s) => s.setBaseOpacity);
  const baseOpacity = useEditorStore((s) => s.recipe.base_opacity ?? 1);
  const [draft, setDraft] = useState<string | null>(null);
  const hex = gradient?.from ?? override ?? parentMemberHex ?? parentGroup?.colour_hex ?? normalizeHex(inherited ?? "") ?? "#9A9A9A";
  const hsb = hexToHsb(hex);
  const hueHold = useRef(hsb.h);
  if (hsb.s > 0) hueHold.current = hsb.h;
  const hue = hsb.s === 0 ? hueHold.current : hsb.h;
  const slide = (nextHue: number, saturation: number, brightness: number) => { hueHold.current = nextHue; setColour(hsbToHex(nextHue, saturation, brightness)); };
  useEffect(() => {
    if (document.activeElement instanceof HTMLInputElement && document.activeElement.dataset.testid === "model-colour-hex") return;
    setDraft(null);
  }, [hex]);
  const memberMode = !!gradient && group?.gradient_mode === "members";
  const startGradient = gradient ?? { from: hex, to: hex.toUpperCase() === "#FFFFFF" ? "#000000" : "#FFFFFF", angle: 0, midpoint: 0.5 };
  const memberColours = memberMode && group ? orderedGroupMembers(group, recipe.layers).map(member => {
    const layer = member.kind === "layer" ? recipe.layers.find(layer => layer.id === member.id) : undefined;
    const name = member.kind === "part" ? parts?.find(part => String(part.index) === member.id)?.name ?? member.id : layer ? isLogoLayer(layer) ? t("editor.branding.logoLayer") : layer.content.value || t("editor.branding.emptyLayer") : member.id;
    return { key: `${member.kind}:${member.id}`, name, hex: memberGradientColour(group, member, recipe.layers)! };
  }) : undefined;

  return (
    <div className="space-y-2 border-t border-border pt-3" data-testid={testId("model-colour-control")} data-hex={hex} data-mode={gradient ? "gradient" : "solid"} data-distribution={memberMode ? "members" : "continuous"} data-custom={canReset} data-scope={target?.kind ?? "all"} data-target-id={target?.id} data-locked={locked ? "1" : undefined}>
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={pickerId} className="block text-[11px] uppercase tracking-[0.12em] text-muted-foreground">
          {t("editor.panel.colour")}
        </label>
        <span className="flex min-w-0 items-center gap-2">
          <span className="min-w-0 truncate text-xs text-muted-foreground" data-testid={testId("model-colour-target")} title={name}>
            {scope?.label ?? (target ? t("editor.colour.scopeSelected", { name }) : t("editor.colour.scopeAll"))}
          </span>
          {!scope?.multiple && <button type="button" data-testid={testId("model-colour-lock")} aria-pressed={locked} aria-label={t(locked ? "editor.colour.unlock" : "editor.colour.lock")} title={t(locked ? "editor.colour.unlock" : "editor.colour.lock")} onClick={() => toggleColourLock(target)} className={`flex h-6 w-6 shrink-0 items-center justify-center border border-foreground ${locked ? "bg-foreground text-background" : "text-foreground"}`}>
            {locked ? <Lock className="h-3.5 w-3.5" strokeWidth={1.5} /> : <LockOpen className="h-3.5 w-3.5" strokeWidth={1.5} />}
          </button>}
        </span>
      </div>
      <fieldset disabled={locked} className="m-0 min-w-0 space-y-2 border-0 p-0 disabled:opacity-50">
      <div role="group" aria-label={t("editor.gradient.fillType")} className="flex border border-border">
        <button type="button" data-testid={testId("colour-mode-solid")} aria-pressed={!gradient} onClick={() => { if (gradient) { setColour(gradient.from); commit(); } }} className={`flex-1 px-2 py-1.5 text-xs ${!gradient ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground"}`}>{t("editor.gradient.solid")}</button>
        <button type="button" data-testid={testId("colour-mode-gradient")} aria-pressed={!!gradient && !memberMode} onClick={() => { if (!gradient || memberMode) { if (group) useEditorStore.getState().setGroupGradientMode(group.id, "continuous", startGradient); else { setGradientForTarget(target, startGradient); commit(); } setDraft(null); } }} className={`flex-1 px-2 py-1.5 text-xs ${gradient && !memberMode ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground"}`}>{t("editor.gradient.linear")}</button>
        {group && <button type="button" data-testid={testId("colour-mode-members")} aria-pressed={memberMode} onClick={() => { if (!memberMode) { useEditorStore.getState().setGroupGradientMode(group.id, "members", startGradient); setDraft(null); } }} className={`flex-1 px-2 py-1.5 text-xs ${memberMode ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground"}`}>{t("editor.gradient.byMember")}</button>}
      </div>
      {gradient ? <GradientColourControl gradient={gradient} onChange={value => setGradientForTarget(target, value)} onCommit={commit} testIds={!global || !selection} memberColours={memberColours} /> : <>
      <input
        id={pickerId}
        data-testid={testId("model-colour-picker")}
        type="color"
        value={hex}
        onChange={(event) => setColour(event.currentTarget.value)}
        onBlur={commit}
        className="block h-9 w-full cursor-pointer border border-border bg-transparent p-1"
      />
      <div className="flex items-center gap-2">
        <input
          aria-label={t("editor.colour.hex")}
          data-testid={testId("model-colour-hex")}
          value={draft ?? hex}
          maxLength={7}
          autoComplete="off"
          spellCheck={false}
          onFocus={() => setDraft(hex)}
          onChange={(event) => {
            const value = event.currentTarget.value;
            setDraft(value);
            const colour = normalizeHex(value);
            if (colour) setColour(colour);
          }}
          onBlur={() => { setDraft(null); commit(); }}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.nativeEvent.isComposing) event.currentTarget.blur();
          }}
          className="min-w-0 flex-1 border border-border bg-transparent px-2 py-1 font-mono text-xs uppercase text-foreground outline-none focus:border-foreground"
        />
      </div>
      {(["h", "s", "b"] as const).map((channel) => {
        const label = t(channel === "h" ? "editor.colour.hue" : channel === "s" ? "editor.colour.saturation" : "editor.colour.brightness");
        const value = channel === "h" ? hue : channel === "s" ? hsb.s : hsb.b;
        const max = channel === "h" ? 360 : 100;
        return (
          <label key={channel} className="flex items-center gap-2 text-xs text-muted-foreground">
            <span className="w-12 shrink-0">{label}</span>
            <input type="range" min={0} max={max} value={value} aria-label={label} data-testid={testId(channel === "h" ? "model-colour-hue" : channel === "s" ? "model-colour-saturation" : "model-colour-brightness")} onChange={(event) => { const next = Number(event.currentTarget.value); slide(channel === "h" ? next : hue, channel === "s" ? next : hsb.s, channel === "b" ? next : hsb.b); }} onPointerUp={commit} onBlur={commit} className="min-w-0 flex-1 accent-foreground" />
            <span className="w-8 text-right font-mono text-foreground">{value}</span>
          </label>
        );
      })}
      </>}
      {global && <ValueSlider
        id="model-opacity"
        testId="model-opacity"
        label={t("editor.model.opacity")}
        unit="pct"
        value={Math.round(baseOpacity * 100)}
        min={0} max={100} hardMin={0} hardMax={100} step={1}
        onChange={value => setBaseOpacity(value / 100)}
        onCommit={commit} onDragStart={beginDrag} onDragEnd={endDrag}
      />}
      <div className="flex justify-end">
        <button
          type="button"
          data-testid={testId("model-colour-reset")}
          disabled={!canReset}
          onClick={() => { setColour(null); commit(); }}
          className="shrink-0 text-xs text-foreground underline underline-offset-4 disabled:text-muted-foreground disabled:no-underline"
        >
          {t(target ? "editor.colour.resetSelected" : "editor.colour.reset")}
        </button>
      </div>
      </fieldset>
    </div>
  );
}
