import { PartThumbnail } from "./PartThumbnail";
import type { BufferGeometry } from "three";
import { useState, type MouseEvent } from "react";
import { Star, Check, Pencil, X, Focus, Eye, EyeOff, Grid2X2, GripVertical } from "lucide-react";
import { useDraggable } from "@dnd-kit/core";
import { useI18n } from "@/features/i18n/I18nProvider";
import { cn } from "@/lib/utils";
import { DOCK_ROW_PX } from "../lib/rowWindow";
import { useEditorStore } from "../store/useEditorStore";

export function PartRow({
  favorite, onFavorite,
  testId,
  geometry,
  index,
  name,
  detail,
  visible,
  selected,
  hovered,
  onHover,
  onHoverEnd,
  onSelect,
  onDoubleSelect,
  onRename,
  onIsolate,
  isolated,
  onToggle,
}: {
  favorite?: boolean;
  onFavorite?: () => void;
  testId: string;
  geometry?: BufferGeometry;
  index?: number;
  name: string;
  detail: string;
  visible: boolean;
  selected?: boolean;
  hovered?: boolean;
  onHover?: () => void;
  onHoverEnd?: () => void;
  /** The lettering row is the recipe's, not one of the model's parts: it has nothing to select. */
  onSelect?: (event: MouseEvent<HTMLButtonElement>) => void;
  onDoubleSelect?: () => void;
  onRename?: (value: string) => void;
  onIsolate?: () => void;
  isolated?: boolean;
  onToggle: () => void;
}) {
  const { t, language } = useI18n();
  const [draft, setDraft] = useState<string | null>(null);
  const saveRename = () => { if (draft !== null) onRename?.(draft); setDraft(null); };
  const wireframeOn = useEditorStore((s) => index != null && (s.outlineParts[String(index)]?.enabled ?? false));
  const toggleWireframePart = useEditorStore((s) => s.toggleWireframePart);
  const select = useEditorStore((s) => s.select);
  const { setNodeRef, setActivatorNodeRef, attributes, listeners, isDragging } = useDraggable({ id: `part:${index ?? "lettering"}`, disabled: index == null || !onSelect, data: { kind: "member", member: { kind: "part", id: String(index) }, name } });
  return (
    // A fixed height, because past 50 rows a row's place in the list is
    // arithmetic (`lib/rowWindow`), not something the browser lays out.
    <li
      ref={setNodeRef}
      style={{ height: DOCK_ROW_PX }}
      className={cn(
        "flex items-center gap-2 border-b border-l-2 border-border px-2",
        selected ? (geometry ? "border-l-teal-700 bg-teal-100" : "border-l-foreground bg-secondary") : "border-l-transparent",
        geometry && "gap-1 px-1",
        hovered && !selected && "border-l-amber-500 bg-amber-50 text-foreground",
        isDragging && "opacity-40",
      )}
      data-testid={testId}
      data-index={index}
      data-visible={visible}
      data-selected={selected}
      data-hovered={hovered}
      data-dragging={isDragging || undefined}
      onPointerEnter={onHover}
      onPointerLeave={onHoverEnd}
    >
      {index != null && onSelect && <button type="button" ref={setActivatorNodeRef} {...attributes} {...listeners} data-testid="part-drag-handle" aria-label={t("editor.groups.dragMember", { name })} title={t("editor.groups.dragHint")} className="shrink-0 cursor-grab touch-none text-muted-foreground active:cursor-grabbing"><GripVertical className="h-3.5 w-3.5" /></button>}
      {draft !== null ? (
        <input autoFocus value={draft} data-testid="part-name-input" aria-label={t("editor.parts.renameInput", { name })}
          onChange={e => setDraft(e.target.value)} onKeyDown={e => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === "Enter") saveRename();
            if (e.key === "Escape") setDraft(null);
          }} className="min-w-0 flex-1" />
      ) : onSelect ? (
        <button type="button" data-testid="part-select" aria-pressed={selected} onPointerDown={event => listeners?.onPointerDown?.(event)} onClick={onSelect} onDoubleClick={onDoubleSelect} title={geometry ? name : t("editor.bulk.multiSelectHint")} className="flex min-w-0 flex-1 touch-none items-center gap-2 text-left">
          {geometry && <PartThumbnail geometry={geometry} />}
          <span className="min-w-0 flex-1 truncate text-xs text-foreground">{name}</span>
          <span className="shrink-0 text-[10px] text-muted-foreground">{detail}</span>
        </button>
      ) : (
        <>
          <span className="min-w-0 flex-1 truncate text-xs text-foreground">{name}</span>
          <span className="shrink-0 text-[10px] text-muted-foreground">{detail}</span>
        </>
      )}
      {onFavorite && draft === null && <button type="button" data-testid="part-favorite" aria-pressed={favorite}
        className="shrink-0 p-1 text-stone-500 aria-pressed:text-amber-600" onClick={onFavorite}
        aria-label={(language==="en"?"Favorite layer ":"收藏圖層 ")+name}><Star size={14} fill={favorite?"currentColor":"none"}/></button>}
      {onRename && (draft === null
        ? <button type="button" data-testid="part-rename" aria-label={t("editor.parts.rename", { name })} onClick={() => setDraft(name)}><Pencil size={14} /></button>
        : <><button type="button" data-testid="part-rename-save" aria-label={t("editor.parts.saveName")} onClick={saveRename}><Check size={14} /></button>
            <button type="button" data-testid="part-rename-cancel" aria-label={t("editor.parts.cancelRename")} onClick={() => setDraft(null)}><X size={14} /></button></>)}
      {onIsolate && <button type="button" data-testid="part-isolate" aria-pressed={!!isolated} aria-label={t(isolated ? "editor.parts.restoreAll" : "editor.parts.isolateNamed", { name })} onClick={onIsolate}><Focus size={14} /></button>}
      {index != null && (
        <button
          type="button"
          data-testid="part-wireframe"
          aria-pressed={wireframeOn}
          aria-label={t("editor.wireframe.partToggle", { name })}
          title={t("editor.wireframe.partToggleTip")}
          onClick={() => {
            toggleWireframePart(index);
            select({ kind: "part", id: String(index) });
          }}
          className={cn("shrink-0", wireframeOn ? "text-foreground" : "text-muted-foreground hover:text-foreground")}
        >
          <Grid2X2 className="h-3.5 w-3.5" strokeWidth={1.5} />
        </button>
      )}
      <button
        type="button"
        data-testid="part-visibility"
        aria-pressed={visible}
        aria-label={t(visible ? "editor.parts.hide" : "editor.parts.show", { name })}
        onClick={onToggle}
        className="shrink-0 text-muted-foreground hover:text-foreground"
      >
        {visible ? <Eye className="h-3.5 w-3.5" strokeWidth={1.5} /> : <EyeOff className="h-3.5 w-3.5" strokeWidth={1.5} />}
      </button>
    </li>
  );
}
