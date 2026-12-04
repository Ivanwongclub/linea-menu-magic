import { useId, useState, type ClipboardEvent, type KeyboardEvent, type PointerEvent } from "react";
import { Button } from "@/components/ui/button";
import { DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useI18n } from "@/features/i18n/I18nProvider";
import { normalizeHex, normalizePantone, normalizeRgb, pantoneHex, type BaseColour } from "../lib/pantone";
import { hexToPickerColour, pickerColourToHex, resolvePaletteColour, rgbText, type ColourFormat, type PickerColour } from "../lib/paletteColour";

const FORMATS = ["hex", "rgb", "pantone"] as const;
const LABELS = { hex: "HEX", rgb: "RGB", pantone: "Pantone" };
const EXAMPLES = { hex: "#233A5E", rgb: "35, 58, 94", pantone: "185 C" };
const clamp = (value: number) => Math.min(1, Math.max(0, value));

function Spectrum({ colour, onChange }: { colour: PickerColour; onChange: (colour: PickerColour) => void }) {
  const { t } = useI18n();
  const instructions = useId();
  const move = (event: PointerEvent<HTMLButtonElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    onChange({
      ...colour,
      saturation: clamp((event.clientX - bounds.left) / bounds.width),
      brightness: 1 - clamp((event.clientY - bounds.top) / bounds.height),
    });
  };
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const step = event.shiftKey ? 0.1 : 0.02;
    const offset = {
      ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowDown: [0, -step], ArrowUp: [0, step],
    }[event.key];
    if (!offset) return;
    event.preventDefault();
    onChange({ ...colour, saturation: clamp(colour.saturation + offset[0]), brightness: clamp(colour.brightness + offset[1]) });
  };
  return (
    <div className="space-y-3">
      <button
        type="button"
        aria-label={t("editor.palette.pick")}
        aria-describedby={instructions}
        data-testid="colour-spectrum"
        className="relative block h-36 w-full touch-none overflow-hidden rounded-md border border-border focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 sm:h-44"
        style={{ backgroundColor: `hsl(${colour.hue} 100% 50%)`, backgroundImage: "linear-gradient(to top, black, transparent), linear-gradient(to right, white, transparent)" }}
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          move(event);
        }}
        onPointerMove={(event) => { if (event.currentTarget.hasPointerCapture(event.pointerId)) move(event); }}
        onKeyDown={onKeyDown}
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_#252525]"
          style={{
            left: `clamp(8px, ${colour.saturation * 100}%, calc(100% - 8px))`,
            top: `clamp(8px, ${(1 - colour.brightness) * 100}%, calc(100% - 8px))`,
            backgroundColor: pickerColourToHex(colour),
          }}
        />
      </button>
      <span id={instructions} className="sr-only">{t("editor.palette.spectrumKeys")}</span>
      <label className="flex items-center gap-3 text-xs text-muted-foreground">
        {t("editor.palette.hue")}
        <input
          type="range"
          min={0}
          max={359}
          value={Math.min(359, Math.round(colour.hue))}
          className="h-3 min-w-0 flex-1 cursor-pointer appearance-none rounded-full bg-[linear-gradient(to_right,red,#ff0,lime,cyan,blue,magenta,red)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 [&::-webkit-slider-thumb]:size-5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-white [&::-webkit-slider-thumb]:bg-neutral-800 [&::-moz-range-thumb]:size-4 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-white [&::-moz-range-thumb]:bg-neutral-800"
          onChange={(event) => onChange({ ...colour, hue: Number(event.currentTarget.value) })}
        />
      </label>
    </div>
  );
}

export function CustomColourDialog({ initial, onApply, onPreview, onCancel, presentation = "dialog" }: {
  initial: BaseColour;
  onApply: (colour: BaseColour) => void;
  onPreview?: (colour: BaseColour) => void;
  onCancel?: () => void;
  presentation?: "dialog" | "inline";
}) {
  const { t } = useI18n();
  const inputId = useId();
  const [format, setFormat] = useState<ColourFormat>(initial.pantone ? "pantone" : "hex");
  const [entry, setEntry] = useState(initial.pantone ?? initial.hex);
  const [fallback, setFallback] = useState(initial.pantone ? initial.hex : "");
  const [colour, setColour] = useState(() => hexToPickerColour(initial.hex));
  const [invalid, setInvalid] = useState(false);
  const code = format === "pantone" ? normalizePantone(entry) : null;
  const needsFallback = !!code && !pantoneHex(code);
  const resolved = resolvePaletteColour(format, entry, fallback);
  const previewHex = pickerColourToHex(colour);

  const edit = (nextFormat: ColourFormat, nextEntry: string, nextFallback = fallback) => {
    setFormat(nextFormat);
    setEntry(nextEntry);
    setFallback(nextFallback);
    setInvalid(false);
    const next = resolvePaletteColour(nextFormat, nextEntry, nextFallback);
    if (next) {
      setColour(hexToPickerColour(next.hex, colour.hue));
      onPreview?.(next);
    }
  };
  const chooseFormat = (next: ColourFormat) => {
    if (next === format) return;
    edit(next, next === "pantone" ? "" : next === "rgb" ? rgbText(previewHex) : previewHex, "");
  };
  const paste = (event: ClipboardEvent<HTMLInputElement>) => {
    const text = event.clipboardData.getData("text").trim();
    if (resolvePaletteColour(format, text) || (format === "pantone" && normalizePantone(text))) return;
    const detected = normalizeRgb(text) ? "rgb" : normalizePantone(text) ? "pantone" : normalizeHex(text) ? "hex" : null;
    if (!detected) return;
    event.preventDefault();
    edit(detected, text, "");
  };
  const pick = (next: PickerColour) => {
    setColour(next);
    setInvalid(false);
    const hex = pickerColourToHex(next);
    if (needsFallback) {
      setFallback(hex);
      const resolvedPreview = resolvePaletteColour(format, entry, hex);
      if (resolvedPreview) onPreview?.(resolvedPreview);
    } else {
      const nextFormat = format === "pantone" ? "hex" : format;
      const nextEntry = nextFormat === "rgb" ? rgbText(hex) : hex;
      setFormat(nextFormat);
      setEntry(nextEntry);
      setFallback("");
      const resolvedPreview = resolvePaletteColour(nextFormat, nextEntry);
      if (resolvedPreview) onPreview?.(resolvedPreview);
    }
  };

  const content = (
    <>
      {presentation === "inline" ? <h3 className="text-lg font-semibold leading-none tracking-tight">{t("editor.palette.custom")}</h3> : <DialogTitle>{t("editor.palette.custom")}</DialogTitle>}
      {presentation !== "inline" && <DialogDescription className="sr-only">{t("editor.palette.input")}</DialogDescription>}
      <form className="space-y-4" onSubmit={(event) => {
        event.preventDefault();
        if (!resolved) { setInvalid(true); return; }
        onApply(resolved);
      }}>
        <Spectrum colour={colour} onChange={pick} />
        <Tabs value={format} onValueChange={(next) => chooseFormat(next as ColourFormat)}>
          <TabsList className="grid h-10 w-full grid-cols-3">
            {FORMATS.map((item) => <TabsTrigger key={item} value={item}>{LABELS[item]}</TabsTrigger>)}
          </TabsList>
          {FORMATS.map((item) => (
            <TabsContent key={item} value={item} className="space-y-2">
              {item === format && (
                <>
                  <label htmlFor={inputId} className="sr-only">{LABELS[format]}</label>
                  <Input id={inputId} value={entry} placeholder={EXAMPLES[format]} autoComplete="off" spellCheck={false}
                    aria-invalid={invalid && !needsFallback}
                    className="h-10 font-mono" onChange={(event) => edit(format, event.currentTarget.value, "")} onPaste={paste} />
                  {needsFallback && (
                    <label className="block space-y-1 text-xs text-muted-foreground">
                      <span>{t("editor.palette.fallback")}</span>
                      <Input value={fallback} placeholder="#233A5E" autoComplete="off" spellCheck={false} aria-invalid={invalid}
                        className="h-10 font-mono" onChange={(event) => edit(format, entry, event.currentTarget.value)} />
                    </label>
                  )}
                </>
              )}
            </TabsContent>
          ))}
        </Tabs>
        {invalid && <p role="alert" className="text-xs text-destructive">{t("editor.palette.invalid")}</p>}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
          <output className="flex items-center gap-2 text-sm" aria-label={t("editor.palette.preview")}>
            <span aria-hidden="true" className="size-8 rounded-md border border-border" style={{ backgroundColor: previewHex }} />
            <span className="font-mono">{previewHex}</span>
          </output>
          <div className="flex gap-2">
            {presentation === "inline"
              ? <Button type="button" variant="ghost" onClick={onCancel}>{t("editor.common.cancel")}</Button>
              : <DialogClose asChild><Button type="button" variant="ghost">{t("editor.common.cancel")}</Button></DialogClose>}
            <Button type="submit">{t("editor.palette.apply")}</Button>
          </div>
        </div>
      </form>
    </>
  );

  return presentation === "inline"
    ? <section role="region" aria-label={t("editor.palette.custom")} data-testid="inline-custom-colour" className="space-y-4 border border-border bg-background p-4">{content}</section>
    : <DialogContent className="max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-[28rem] overflow-y-auto rounded-xl p-5 sm:p-6">{content}</DialogContent>;
}
