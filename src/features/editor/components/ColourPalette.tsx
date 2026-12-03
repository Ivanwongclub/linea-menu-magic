import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useI18n } from "@/features/i18n/I18nProvider";
import type { EditorColour } from "../hooks/useEditorProduct";
import { normalizePantone, pantoneHex, parseColourInput, type BaseColour } from "../lib/pantone";

const PRESETS = [
  ["Ivory", "#F0E9D8"], ["Charcoal", "#262626"], ["Midnight Navy", "#233A5E"],
  ["Deep Teal", "#1F7066"], ["Brick Red", "#A64835"], ["Olive", "#69774A"],
  ["Sand", "#BBA17A"], ["Slate", "#647485"], ["Plum", "#774862"], ["Amber", "#D59B34"],
] as const;

export function ColourPalette({ colours, selectedId, custom, onSelect, onCustom }: {
  colours: EditorColour[];
  selectedId: string | null;
  custom: BaseColour | null;
  onSelect: (colour: EditorColour) => void;
  onCustom: (colour: BaseColour | null) => void;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [fallback, setFallback] = useState("");
  const [invalid, setInvalid] = useState(false);
  const available = colours.filter((colour) => colour.hex);
  const presets = PRESETS.filter(([, hex]) => !available.some((colour) => colour.hex?.toUpperCase() === hex))
    .slice(0, Math.max(0, 10 - available.length));
  const selected = available.find((colour) => colour.id === selectedId);
  const value = parseColourInput(input, fallback);
  const unresolvedPantone = normalizePantone(input) && !pantoneHex(input);
  return (
    <div className="space-y-3" data-testid="model-colour-palette">
      <div className="flex flex-wrap gap-2">
        {available.map((colour) => (
          <button
            key={colour.id}
            type="button"
            data-testid="colour-swatch"
            title={colour.name}
            aria-label={colour.name}
            aria-pressed={!custom && colour.id === selectedId}
            onClick={() => onSelect(colour)}
            className="size-9 border border-border aria-pressed:outline aria-pressed:outline-1 aria-pressed:outline-offset-2"
            style={{ backgroundColor: colour.hex ?? undefined }}
          />
        ))}
        {presets.map(([name, hex]) => (
          <button
            key={hex}
            type="button"
            data-testid="colour-preset"
            title={name}
            aria-label={name}
            aria-pressed={custom?.hex === hex && !custom.pantone}
            onClick={() => onCustom({ hex, pantone: null })}
            className="size-9 border border-border aria-pressed:outline aria-pressed:outline-1 aria-pressed:outline-offset-2"
            style={{ backgroundColor: hex }}
          />
        ))}
      </div>
      {(custom || selected) && <p className="text-sm">{custom ? (custom.pantone ?? custom.hex) : selected?.name}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" variant="outline" aria-expanded={open} onClick={() => {
          setInput(custom?.pantone ?? custom?.hex ?? "");
          setFallback(custom?.hex ?? "");
          setInvalid(false);
          setOpen(!open);
        }}>{t("editor.palette.custom")}</Button>
        {custom && <Button type="button" size="sm" variant="ghost" onClick={() => onCustom(null)}>{t("editor.palette.reset")}</Button>}
      </div>
      {open && (
        <div className="space-y-2" onKeyDown={(event) => {
          if (event.key === "Enter" && value) {
            event.preventDefault();
            onCustom(value);
            setOpen(false);
          }
        }}>
          <div className="flex gap-2">
            <input className="h-9 w-10 shrink-0 cursor-pointer border border-border bg-background p-1" type="color"
              aria-label={t("editor.palette.pick")} value={value?.hex ?? custom?.hex ?? "#808080"}
              onChange={(event) => { setInput(event.currentTarget.value); setInvalid(false); }} />
            <Input aria-label={t("editor.palette.input")} placeholder="#233A5E, rgb(35, 58, 94), 185 C"
              value={input} onChange={(event) => { setInput(event.currentTarget.value); setInvalid(false); }} />
          </div>
          {unresolvedPantone && <Input aria-label={t("editor.palette.fallback")} placeholder={t("editor.palette.fallback")}
            value={fallback} onChange={(event) => { setFallback(event.currentTarget.value); setInvalid(false); }} />}
          {invalid && <p role="alert" className="text-xs text-destructive">{t("editor.palette.invalid")}</p>}
          <Button type="button" size="sm" onClick={() => {
            if (!value) { setInvalid(true); return; }
            onCustom(value);
            setOpen(false);
          }}>{t("editor.palette.apply")}</Button>
        </div>
      )}
    </div>
  );
}
