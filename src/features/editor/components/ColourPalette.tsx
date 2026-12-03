import { useState } from "react";
import { Check, Pipette } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogTrigger } from "@/components/ui/dialog";
import { useI18n } from "@/features/i18n/I18nProvider";
import type { EditorColour } from "../hooks/useEditorProduct";
import { normalizeHex, type BaseColour } from "../lib/pantone";
import { CustomColourDialog } from "./CustomColourDialog";

const PRESETS = [
  ["Ivory", "#F0E9D8"], ["Charcoal", "#262626"], ["Midnight Navy", "#233A5E"],
  ["Deep Teal", "#1F7066"], ["Brick Red", "#A64835"], ["Olive", "#69774A"],
  ["Sand", "#BBA17A"], ["Slate", "#647485"], ["Plum", "#774862"], ["Amber", "#D59B34"],
] as const;

function Swatch({ name, hex, selected, testId, onClick }: {
  name: string;
  hex: string;
  selected: boolean;
  testId: string;
  onClick: () => void;
}) {
  return (
    <button type="button" data-testid={testId} title={name} aria-label={name} aria-pressed={selected}
      onClick={onClick}
      className="relative grid h-10 min-w-0 place-items-center rounded-md border border-foreground/10 transition-shadow hover:ring-1 hover:ring-foreground/50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 aria-pressed:ring-1 aria-pressed:ring-foreground aria-pressed:ring-offset-2"
      style={{ backgroundColor: hex }}>
      {selected && <Check aria-hidden="true" className="size-5 rounded-full bg-black/70 p-0.5 text-white" />}
    </button>
  );
}

export function ColourPalette({ colours, selectedId, custom, onSelect, onCustom }: {
  colours: EditorColour[];
  selectedId: string | null;
  custom: BaseColour | null;
  onSelect: (colour: EditorColour) => void;
  onCustom: (colour: BaseColour | null) => void;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const available = colours.flatMap((colour) => {
    const hex = normalizeHex(colour.hex ?? "");
    return hex ? [{ ...colour, hex }] : [];
  });
  const presets = PRESETS.filter(([, hex]) => !available.some((colour) => colour.hex === hex))
    .slice(0, Math.max(0, 10 - available.length));
  const selected = available.find((colour) => colour.id === selectedId);
  const current = custom ?? (selected ? { hex: selected.hex, pantone: null } : null);
  const named = custom && !custom.pantone ? presets.find(([, hex]) => hex === custom.hex)?.[0] : selected?.name;
  const currentLabel = custom?.pantone ?? named;

  return (
    <div className="space-y-3" data-testid="model-colour-palette">
      {current && (
        <div className="flex items-center gap-2.5" data-testid="selected-model-colour">
          <span aria-hidden="true" className="size-8 shrink-0 rounded-md border border-border" style={{ backgroundColor: current.hex }} />
          <div className="min-w-0">
            {currentLabel && <p className="truncate text-sm font-medium">{currentLabel}</p>}
            <p className="font-mono text-xs text-muted-foreground">{current.hex}</p>
          </div>
        </div>
      )}
      <div className="grid grid-cols-5 gap-2">
        {available.map((colour) => (
          <Swatch key={colour.id} name={colour.name} hex={colour.hex} selected={!custom && colour.id === selectedId}
            testId="colour-swatch" onClick={() => onSelect(colour)} />
        ))}
        {presets.map(([name, hex]) => (
          <Swatch key={hex} name={name} hex={hex} selected={custom?.hex === hex && !custom.pantone}
            testId="colour-preset" onClick={() => onCustom({ hex, pantone: null })} />
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button type="button" size="sm" variant="outline" className="min-h-10 flex-1 gap-2">
              <Pipette aria-hidden="true" className="size-4" />
              {t("editor.palette.custom")}
            </Button>
          </DialogTrigger>
          {open && (
            <CustomColourDialog
              initial={current ?? { hex: "#808080", pantone: null }}
              onApply={(colour) => {
                onCustom(colour);
                setOpen(false);
              }}
            />
          )}
        </Dialog>
        {custom && <Button type="button" size="sm" variant="ghost" className="min-h-10" onClick={() => onCustom(null)}>{t("editor.palette.reset")}</Button>}
      </div>
    </div>
  );
}
