import { useId } from "react";
import { useI18n } from "@/features/i18n/I18nProvider";
import { ColourPalette } from "@/features/editor/components/ColourPalette";
import { ModelFormatSelect } from "@/features/editor/components/ModelFormatSelect";
import { finishMarketingName } from "@/features/finishes/finishAxisLine";
import { PREVIEW_FINISHES, type PreviewFinish, type useProductPreview } from "./useProductPreview";

export function ProductPreviewControls({ preview, placement = "desktop", onCustomExpandedChange }: {
  preview: ReturnType<typeof useProductPreview>;
  placement?: "desktop" | "mobile";
  onCustomExpandedChange?: (open: boolean) => void;
}) {
  const { t, language } = useI18n();
  const finishLabel = useId();
  return (
    <section className={`space-y-4 border border-border bg-background ${placement === "mobile"
      ? "sticky top-[calc(var(--site-header-height)_+_0.5rem_+_56.25vw_-_1.6875rem_+_0.75rem)] z-10 mb-0 max-h-[calc(100dvh_-_var(--site-header-height)_-_56.25vw_+_1.6875rem_-_3.25rem)] overflow-y-auto overscroll-contain p-3 lg:hidden"
      : "mb-5 hidden p-4 lg:block"}`} data-testid={`product-preview-controls-${placement}`}>
      <div className="space-y-2">
        <h2 className="text-[11px] uppercase tracking-[0.12em] text-muted-foreground">{t("editor.panel.colour")}</h2>
        <ColourPalette colours={preview.colours} selectedId={preview.selectedColour?.id ?? null} custom={preview.custom}
          onSelect={(colour) => preview.selectColour(colour.id)} onCustom={preview.setCustom} inlineCustom onInlineOpenChange={onCustomExpandedChange} />
      </div>
      <div className="space-y-2">
        <label htmlFor={finishLabel} className="block text-[11px] uppercase tracking-[0.12em] text-muted-foreground">
          {t("editor.panel.finish")}
        </label>
        <select id={finishLabel} data-testid="product-preview-finish" className="h-9 w-full border border-border bg-background px-2 text-sm"
          value={preview.finishes.length ? (preview.finish?.id ?? "") : (preview.surface ?? "")}
          onChange={(event) => {
            const value = event.target.value;
            if (preview.finishes.length) preview.setFinishId(value || null);
            else preview.setSurface(value ? value as PreviewFinish : null);
          }}>
          <option value="">{t("product.preview.originalFinish")}</option>
          {preview.finishes.length
            ? preview.finishes.map((finish) => <option key={finish.id} value={finish.id}>{finishMarketingName(finish, language)}</option>)
            : Object.keys(PREVIEW_FINISHES).map((surface) => <option key={surface} value={surface}>{t(`product.preview.${surface}`)}</option>)}
        </select>
      </div>
      {preview.choice.formats.length > 1 && <ModelFormatSelect formats={preview.choice.formats} active={preview.choice.active}
        onChange={preview.choice.select} />}
    </section>
  );
}
