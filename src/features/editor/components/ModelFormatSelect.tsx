import { useId } from "react";
import { useI18n } from "@/features/i18n/I18nProvider";
import { formatLabel, type ModelFormat } from "../lib/catalogueModel";

export function ModelFormatSelect({ formats, active, onChange, unavailable = false }: {
  formats: { format: ModelFormat; path: string }[];
  active?: ModelFormat;
  onChange: (format: ModelFormat) => void;
  unavailable?: boolean;
}) {
  const id = useId();
  const { t } = useI18n();
  if (!active) return null;
  return (
    <div className="flex items-center justify-between gap-3">
      {unavailable && <span role="status" className="max-w-48 text-[11px] leading-tight text-muted-foreground">{t("editor.format.unavailable")}</span>}
      <label htmlFor={id} className="text-xs text-muted-foreground">{t("editor.format.label")}</label>
      <select id={id} data-testid="model-format-select" value={active}
        aria-disabled={formats.length === 1} disabled={formats.length === 1}
        className="min-w-24 rounded-none border border-border bg-background px-2 py-1.5 text-sm disabled:opacity-75"
        onChange={(event) => onChange(event.target.value as ModelFormat)}>
        {formats.map(({ format, path }) => <option key={format} value={format}>{formatLabel(format, path)}</option>)}
      </select>
    </div>
  );
}
