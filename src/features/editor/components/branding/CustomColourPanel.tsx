import { useState } from "react";
import { useI18n } from "@/features/i18n/I18nProvider";
import { normalizeHex, normalizePantone, pantoneHex, resolveCustomColour } from "../../lib/pantone";
import type { LayerAppearance } from "../../lib/recipe";

const FIELD_LABEL = "text-[11px] uppercase tracking-[0.12em] text-muted-foreground";

/** A local Pantone/HEX draft shared by single-target and bulk appearance controls. */
export function CustomColourPanel({
  ownerId,
  appearance,
  onChange,
  onDone,
}: {
  ownerId: string;
  appearance: LayerAppearance;
  onChange: (patch: Partial<LayerAppearance>) => void;
  onDone: () => void;
}) {
  const { t } = useI18n();
  const existing = appearance.custom;
  const [pantone, setPantone] = useState(existing?.pantone ?? "");
  const [hex, setHex] = useState(existing?.hex ?? "#000000");
  const resolved = resolveCustomColour({ pantone, hex });
  const known = pantone.trim() !== "" && !!pantoneHex(pantone);
  const codeInvalid = pantone.trim() !== "" && normalizePantone(pantone) === null;

  return (
    <div className="w-full space-y-2 border border-border p-2" data-testid="custom-colour-panel">
      <div className="flex items-center gap-2">
        <label className={FIELD_LABEL} htmlFor={`pantone-${ownerId}`}>
          {t("editor.appearance.pantone")}
        </label>
        <input
          id={`pantone-${ownerId}`}
          data-testid="custom-pantone"
          value={pantone}
          autoComplete="off"
          onChange={(event) => {
            setPantone(event.target.value);
            const found = pantoneHex(event.target.value);
            if (found) setHex(found);
          }}
          placeholder="185 C"
          className="w-24 border-b border-border bg-transparent py-0.5 text-sm text-foreground outline-none focus:border-foreground"
        />
        <input
          type="color"
          data-testid="custom-pick"
          aria-label={t("editor.appearance.pick")}
          value={normalizeHex(hex) ?? "#000000"}
          onChange={(event) => setHex(event.target.value)}
          className="h-6 w-8 shrink-0 border border-border bg-transparent p-0"
        />
        <input
          data-testid="custom-hex"
          aria-label={t("editor.appearance.hex")}
          value={hex}
          autoComplete="off"
          onChange={(event) => setHex(event.target.value)}
          className="w-24 border-b border-border bg-transparent py-0.5 font-mono text-xs text-foreground outline-none focus:border-foreground"
        />
      </div>
      <p className="text-[11px] text-muted-foreground" data-testid="custom-colour-hint">
        {codeInvalid
          ? t("editor.appearance.pantoneInvalid")
          : known
            ? t("editor.appearance.pantoneKnown")
            : pantone.trim()
              ? t("editor.appearance.pantoneUnknown")
              : t("editor.appearance.customHint")}
      </p>
      <div className="flex items-center gap-2">
        <button
          type="button"
          data-testid="custom-apply"
          disabled={!resolved}
          onClick={() => {
            if (!resolved) return;
            onChange({
              custom: resolved,
              finish_id: null,
              colour_hex: resolved.hex,
              gradient: undefined,
              ...(!appearance.source_finish_id && appearance.finish_id && appearance.mode !== "part"
                ? { source_finish_id: appearance.finish_id, source_finish_mode: appearance.mode }
                : {}),
            });
            onDone();
          }}
          className="border border-foreground px-2 py-0.5 text-[11px] tracking-[0.05em] text-foreground disabled:border-border disabled:text-muted-foreground"
        >
          {t("editor.appearance.applyCustom")}
        </button>
        <button type="button" data-testid="custom-cancel" onClick={onDone} className="text-[11px] text-muted-foreground hover:text-foreground">
          {t("editor.common.cancel")}
        </button>
      </div>
    </div>
  );
}
