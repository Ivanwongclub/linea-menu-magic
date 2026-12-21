import { useRef, useState } from "react";
import { Eye, EyeOff, FolderInput, FolderOpen, Maximize2, Palette, RotateCcw } from "lucide-react";
import { useI18n } from "@/features/i18n/I18nProvider";
import { cn } from "@/lib/utils";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useEditorStore } from "../store/useEditorStore";
import { RulerToggle } from "./RulerToggle";
import { ColourPalette } from "./ColourPalette";
import type { EditorColour } from "../hooks/useEditorProduct";

/**
 * The floating view tools (E2 U9), bottom-right over the viewport, with a
 * separate appearance shortcut adjacent on narrow screens.
 *
 * **This retires Phase 3 R2, "no floating toolbar over the viewport."** R2 was
 * written when there were no view tools to put in one and a toolbar would have
 * been a box of disabled buttons; it is retired deliberately here, with the
 * cluster held to what E2 §3.4 item 4 allows — *view* tools only. Reset view,
 * zoom to fit and the ruler change where the model is looked at from; they
 * change nothing about what gets made. Undo and redo are document verbs and
 * stayed in the document bar in U7.
 *
 * Outline (外框) lives in the side panel. A narrow-screen quick colour
 * popover reuses the same appearance state as the detailed panel and remains
 * outside the view-only tool group.
 *
 * The brush size joins the cluster only while a paint zone is armed, because
 * that is the one moment the pointer is on the model and the control is a
 * hand's width away in the panel. The zone's own `zone-brush` stays where it
 * is: same value, two places to reach it, like the two part-visibility
 * controls (standing ruling 5).
 *
 * `EditorViewport` does not render this under `?calibration=1`: the cluster is
 * chrome over the canvas, and every render baseline is measured in pixels.
 */
export function ViewportTools({
  ruler,
  onRulerToggle,
  onResetView,
  onZoomToFit,
  canFit,
  onOpenFile,
  showEditingGuides,
  onEditingGuidesToggle,
  showQuickColour,
  colours,
  selectedColour,
  onSelectColour,
}: {
  ruler: boolean;
  onRulerToggle: () => void;
  onResetView: () => void;
  onZoomToFit: () => void;
  /** False until the model has reported its bounds — there is nothing to fit to yet. */
  canFit: boolean;
  onOpenFile: (files: File[]) => void;
  showEditingGuides: boolean;
  onEditingGuidesToggle: () => void;
  showQuickColour: boolean;
  colours: EditorColour[];
  selectedColour: EditorColour | null;
  onSelectColour: (colour: EditorColour) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const folderRef = useRef<HTMLInputElement>(null);
  const viewportBackgroundHex = useEditorStore((s) => s.viewportBackgroundHex);
  const setViewportBackgroundHex = useEditorStore((s) => s.setViewportBackgroundHex);
  const { t } = useI18n();
  const paintZoneId = useEditorStore((s) => s.zoneTool === "brush" ? s.paintZoneId : null);
  const brushRadiusMm = useEditorStore((s) => s.brushRadiusMm);
  const setBrushRadius = useEditorStore((s) => s.setBrushRadius);
  const [quickColourOpen, setQuickColourOpen] = useState(false);
  const baseColour = useEditorStore((s) => s.recipe.base_colour);
  const baseColourHex = useEditorStore((s) => s.recipe.base_colour_hex);
  const setBaseColour = useEditorStore((s) => s.setBaseColour);

  return (
    <div className="absolute bottom-3 right-3 z-10 flex max-w-[calc(100%-1.5rem)] flex-wrap items-center justify-end gap-1.5" data-testid="viewport-toolbar">
      {paintZoneId && (
        <label
          className="flex items-center gap-1.5 border border-border bg-background/90 px-2.5 py-1.5 text-xs tracking-wide text-foreground"
          data-testid="viewport-brush"
          data-value={brushRadiusMm}
        >
          {t("editor.zones.brush")}
          <input
            type="range"
            data-testid="viewport-brush-input"
            aria-label={t("editor.zones.brush")}
            min={0.2}
            max={5}
            step={0.1}
            value={brushRadiusMm}
            onChange={(event) => setBrushRadius(Number(event.target.value))}
            className="w-20 accent-foreground"
          />
          <span className="tabular-nums text-muted-foreground">{brushRadiusMm.toFixed(1)}</span>
        </label>
      )}

      <div className="flex items-center overflow-hidden rounded-lg border border-border bg-background/95 shadow-sm">
        <label title={t("editor.tools.canvasBackground")} className="flex h-[30px] cursor-pointer items-center gap-1 border-r px-2">
          <input type="color" aria-label={t("editor.tools.canvasBackground")} data-testid="viewport-background"
            value={viewportBackgroundHex} onChange={event => setViewportBackgroundHex(event.currentTarget.value)}
            className="h-5 w-5 cursor-pointer rounded border bg-transparent p-0" />
          <span className="hidden text-[10px] text-muted-foreground lg:inline">{t("editor.tools.canvasBackgroundShort")}</span>
        </label>
        <ToolButton testId="view-reset" label={t("editor.viewport.resetView")} onClick={onResetView}>
          <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.5} />
        </ToolButton>
        <ToolButton testId="view-fit" label={t("editor.viewport.zoomToFit")} onClick={onZoomToFit} disabled={!canFit}>
          <Maximize2 className="h-3.5 w-3.5" strokeWidth={1.5} />
        </ToolButton>
        <ToolButton testId="view-editing-guides" label={t(showEditingGuides ? "editor.viewport.hideGuides" : "editor.viewport.showGuides")} pressed={showEditingGuides} onClick={onEditingGuidesToggle}>
          {showEditingGuides ? <Eye className="h-3.5 w-3.5" strokeWidth={1.5} /> : <EyeOff className="h-3.5 w-3.5" strokeWidth={1.5} />}
        </ToolButton>
        <ToolButton testId="view-open-model" label={t("editor.viewport.openModel")} onClick={() => fileRef.current?.click()}>
          <FolderOpen className="h-3.5 w-3.5" strokeWidth={1.5} />
        </ToolButton>
        <ToolButton testId="view-open-folder" label={t("editor.viewport.openFolder")} onClick={() => folderRef.current?.click()}>
          <FolderInput className="h-3.5 w-3.5" strokeWidth={1.5} />
        </ToolButton>
        <input ref={folderRef} type="file" multiple {...{ webkitdirectory: "" }} className="hidden" data-testid="view-open-folder-input" onChange={(e) => {
          onOpenFile(Array.from(e.target.files ?? [])); e.target.value = "";
        }} />
        <input
          ref={fileRef}
          type="file"
          accept=".glb,.obj,.stl,.mtl,.png,.jpg,.jpeg,.webp,.gif,.bmp"
          multiple
          className="hidden"
          data-testid="view-open-model-input"
          onChange={(e) => {
            onOpenFile(Array.from(e.target.files ?? []));
            e.target.value = "";
          }}
        />
      </div>

      {showQuickColour && (
        <Popover open={quickColourOpen} onOpenChange={setQuickColourOpen}>
          <PopoverTrigger asChild>
            <button
              type="button"
              data-testid="viewport-quick-colour"
              aria-label={t("editor.panel.colour")}
              title={t("editor.panel.colour")}
              className="flex h-[30px] w-[30px] items-center justify-center border border-border bg-background/90 text-foreground transition-colors hover:bg-secondary lg:hidden"
            >
              <Palette className="h-3.5 w-3.5" strokeWidth={1.5} />
            </button>
          </PopoverTrigger>
          <PopoverContent
            data-testid="viewport-quick-colour-popover"
            side="top"
            align="start"
            sideOffset={8}
            collisionPadding={8}
            className="max-h-[min(70dvh,32rem)] w-[min(14rem,calc(100vw-1rem))] overflow-y-auto bg-background p-3 text-foreground shadow-xl"
            style={{ backgroundColor: "hsl(var(--background))" }}
          >
            <ColourPalette
              colours={colours}
              selectedId={selectedColour?.id ?? null}
              custom={baseColour ?? (baseColourHex ? { hex: baseColourHex, pantone: null } : null)}
              onSelect={onSelectColour}
              onCustom={setBaseColour}
              inlineCustom
              compact
            />
          </PopoverContent>
        </Popover>
      )}
      <RulerToggle active={ruler} onToggle={onRulerToggle} />
    </div>
  );
}

function ToolButton({
  testId,
  label,
  disabled,
  pressed,
  onClick,
  children,
}: {
  testId: string;
  label: string;
  disabled?: boolean;
  pressed?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      data-testid={testId}
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "flex h-[30px] w-[30px] items-center justify-center text-foreground transition-colors",
        "hover:bg-secondary disabled:text-muted-foreground disabled:hover:bg-transparent",
      )}
    >
      {children}
    </button>
  );
}
