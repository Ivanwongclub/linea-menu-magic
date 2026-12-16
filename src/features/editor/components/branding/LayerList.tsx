import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Eye, EyeOff, Grid2X2, GripVertical, X } from "lucide-react";
import { useRef, useState, type MutableRefObject } from "react";
import { useI18n } from "@/features/i18n/I18nProvider";
import { cn } from "@/lib/utils";
import { useEditorStore } from "../../store/useEditorStore";
import { isLogoLayer, type Layer } from "../../lib/recipe";
import { deleteLogoAsset, type LogoSource } from "../../hooks/useLogoAssets";
import { LayerTextInput } from "./LayerTextInput";

/**
 * The layers on the part, in the order they are applied (E2 U2): the list and
 * its rows. A text label edits in place; its relief, appearance and placement
 * remain in Properties (U6). Clicking a name or adding a blank layer focuses
 * the inline input so typing never depends on finding the panel below.
 */
export function LayerList({ layers, logoSources }: { layers: Layer[]; logoSources: Record<string, LogoSource> }) {
  const { t } = useI18n();
  const multiSelection = useEditorStore(s => s.multiSelection);
  const selectRange = useEditorStore(s => s.selectRange);
  const rangeAnchor = useRef<string | null>(null);

  if (layers.length === 0) return <p className="text-xs text-muted-foreground">{t("editor.branding.empty")}</p>;

  return (
      <SortableContext items={layers.map((l) => `layer:${l.id}`)} strategy={verticalListSortingStrategy}>
        <ul className="space-y-1.5" aria-label={t("editor.branding.layers")} data-testid="text-layers">
          {layers.map((layer) => (
            <LayerRow key={layer.id} layer={layer} layers={layers} selected={multiSelection.some(item => item.kind === "layer" && item.id === layer.id)} logoSource={logoSources[layer.id]} rangeAnchor={rangeAnchor} selectRange={selectRange} />
          ))}
        </ul>
      </SortableContext>
  );
}

function LayerRow({ layer, layers, selected, logoSource, rangeAnchor, selectRange }: { layer: Layer; layers: Layer[]; selected: boolean; logoSource?: LogoSource; rangeAnchor: MutableRefObject<string | null>; selectRange: (range: {kind: "layer"; id: string}[]) => void }) {
  const { t } = useI18n();
  const select = useEditorStore((s) => s.select);
  const artwork = useEditorStore(s=>!!s.recipe.artwork_key && !s.localModel);
  const removeLayer = useEditorStore((s) => s.removeLayer);
  const wireframeOn = useEditorStore((s) => s.outlineLayers[layer.id]?.enabled ?? false);
  const toggleWireframeLayer = useEditorStore((s) => s.toggleWireframeLayer);
  const [editing, setEditing] = useState(selected && !isLogoLayer(layer) && !layer.content.value);
  const onDelete = () => {
    // A logo's file goes with its layer (4k R7); an undo puts both back.
    if (isLogoLayer(layer) && layer.content.asset_id) void deleteLogoAsset(layer.content.asset_id);
    removeLayer(layer.id);
  };
  const name = isLogoLayer(layer) ? t("editor.branding.logoLayer") : layer.content.value || t("editor.branding.emptyLayer");
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: `layer:${layer.id}`, data: { kind: "member", member: { kind: "layer", id: layer.id }, name } });

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      data-testid="text-layer-row"
      data-layer-id={layer.id}
      data-selected={selected}
      data-dragging={isDragging || undefined}
      className={cn(
        "group flex border bg-background transition-colors",
        selected ? "border-foreground" : "border-border hover:border-foreground/40",
        isDragging && "opacity-40",
      )}
    >
      <div className="flex flex-1 min-w-0 items-center">
        <button
          type="button"
          ref={setActivatorNodeRef}
          data-testid="text-layer-handle"
          aria-label={t("editor.branding.reorder")}
          className="self-stretch px-1.5 text-muted-foreground hover:text-foreground cursor-grab active:cursor-grabbing touch-none"
          {...attributes}
          {...listeners}
        >
          <GripVertical className="w-3.5 h-3.5" strokeWidth={1.5} />
        </button>
        <div data-testid="text-layer-select" className="flex-1 min-w-0">
          {!isLogoLayer(layer) && editing ? (
            <LayerTextInput
              layer={layer}
              testId="text-layer-inline-content"
              autoFocus
              onFinish={() => setEditing(false)}
              className="block w-full min-w-0 bg-transparent py-2 pr-2 text-sm tracking-wide text-foreground outline-none placeholder:text-muted-foreground placeholder:italic"
            />
          ) : (
            <button
              type="button"
              aria-pressed={selected}
              onPointerDown={event => listeners?.onPointerDown?.(event)}
              title={t("editor.bulk.multiSelectHint")}
              onClick={(event) => {
                const additive = event.metaKey || event.ctrlKey;
                if (event.shiftKey) {
                  const anchor = rangeAnchor.current ?? (useEditorStore.getState().selection?.kind === "layer" ? useEditorStore.getState().selection!.id : layer.id);
                  const from = layers.findIndex(item => item.id === anchor);
                  const to = layers.findIndex(item => item.id === layer.id);
                  if (from >= 0 && to >= 0) selectRange(layers.slice(Math.min(from, to), Math.max(from, to) + 1).map(item => ({ kind: "layer" as const, id: item.id })));
                  else select({ kind: "layer", id: layer.id }, true);
                } else {
                  rangeAnchor.current = layer.id;
                  select({ kind: "layer", id: layer.id }, additive);
                  if (!additive && !isLogoLayer(layer)) setEditing(true);
                }
              }}
              className="block w-full min-w-0 py-2 pr-2 text-left"
            >
              {isLogoLayer(layer) ? (
                <span className="flex items-center gap-2">
                  <LogoThumbnail source={logoSource} />
                  <span className="truncate text-sm tracking-wide text-foreground">{t("editor.branding.logoLayer")}</span>
                </span>
              ) : (
                <span className={cn("block truncate text-sm tracking-wide", layer.content.value ? "text-foreground" : "text-muted-foreground italic")}>
                  {layer.content.value || t("editor.branding.emptyLayer")}
                </span>
              )}
            </button>
          )}
        </div>
        {artwork && <button type="button" data-testid="layer-visibility" aria-pressed={layer.visible}
          title={t(layer.visible ? "editor.parts.hide" : "editor.parts.show", { name })}
          aria-label={t(layer.visible ? "editor.parts.hide" : "editor.parts.show", { name })}
          className="self-stretch px-2 text-muted-foreground hover:text-foreground"
          onClick={()=>{
            const state=useEditorStore.getState();
            state.updateLayer(layer.id,{visible:!layer.visible});
            state.commit();
            if(selected && layer.visible) select(null);
          }}>
          {layer.visible ? <Eye size={14}/> : <EyeOff size={14}/>}
        </button>}
        <button
          type="button"
          data-testid="text-layer-wireframe"
          aria-pressed={wireframeOn}
          aria-label={t("editor.wireframe.layerToggle", { name })}
          title={t("editor.wireframe.layerToggleTip")}
          onClick={() => {
            toggleWireframeLayer(layer.id);
            select({ kind: "layer", id: layer.id });
          }}
          className={cn("self-stretch px-2", wireframeOn ? "text-foreground" : "text-muted-foreground hover:text-foreground")}
        >
          <Grid2X2 className="w-3.5 h-3.5" strokeWidth={1.5} />
        </button>
        <button
          type="button"
          data-testid="text-layer-delete"
          aria-label={t("editor.branding.delete")}
          onClick={onDelete}
          className="self-stretch px-2 text-muted-foreground hover:text-foreground"
        >
          <X className="w-3.5 h-3.5" strokeWidth={1.5} />
        </button>
      </div>
    </li>
  );
}

/** The uploaded artwork itself, at row size (4k R4) — vector or raster (6a). */
function LogoThumbnail({ source }: { source?: LogoSource }) {
  if (!source) return <span className="h-5 w-5 shrink-0 border border-border bg-secondary" data-testid="logo-thumbnail" data-loaded="false" />;
  const src = source.kind === "raster" ? source.url : `data:image/svg+xml;utf8,${encodeURIComponent(source.svg)}`;
  return <img src={src} alt="" data-testid="logo-thumbnail" data-loaded="true" data-kind={source.kind} className="h-5 w-5 shrink-0 object-contain" />;
}
