import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { Layers, PanelRightOpen, Maximize, Minimize, Columns2 } from "lucide-react";
import { useI18n } from "@/features/i18n/I18nProvider";
import { cn } from "@/lib/utils";
import { useWorkspaceLayout } from "../../hooks/useWorkspaceLayout";
import { WIDE_QUERY, widthFromDrag } from "../../lib/workspaceLayout";
import { DocumentBar } from "./DocumentBar";
import { BottomSheet } from "./BottomSheet";
import { WorkspaceProvider } from "./WorkspaceContext";
import type { AutosaveStatus } from "../../hooks/useAutosaveDraft";
import { useUndoShortcuts } from "../../hooks/useUndoShortcuts";

interface WorkspaceShellProps {
  banner?: ReactNode;
  viewport: ReactNode;
  panel: ReactNode;
  layerPanel?: ReactNode;
  /**
   * The manufacturing verdict (E2 U10). It sits here rather than in the
   * viewport column because it judges the design, not the view, so it spans
   * the viewport *and* the controls. Not drawn under `?calibration=1`, as it
   * never was.
   */
  strip?: ReactNode;
  /**
   * What the document bar says (E2 U7). The shell renders the bar rather than
   * taking it as a node, because the workspace menu in it drives the layout
   * this component owns — two `useWorkspaceLayout` callers would be two
   * independent layouts.
   */
  document?: { name: string; saveStatus?: AutosaveStatus; designsLink?: boolean; onLoadLatest?: () => void; onOverwrite?: () => Promise<boolean> };
}

/**
 * The workspace (E2 U4). Full height below the site header, with the model on
 * one side and the controls on the other; which side, how wide, and whether
 * the controls are collapsed is the buyer's, remembered per user
 * (`useWorkspaceLayout`) and reset from the workspace menu.
 *
 * Fixed zones, not free docking (E2 §3.4 item 1): the panel takes the left or
 * the right edge and nothing else. **Below `lg` there are no edges to take, so
 * since U11 the controls are a bottom sheet** (E2 §3.3) — three snap points
 * and a segmented control, with the viewport floored at 200 px. The strip
 * stays below both, as U10 put it.
 *
 * The fixed site header's height is one token (`--site-header-height`,
 * index.css), so the viewport's bottom edge can't drift below the fold.
 */
export function WorkspaceShell({ banner, viewport, panel, layerPanel, strip, document }: WorkspaceShellProps) {
  // Anonymous previews have no DocumentBar, but need the same editing shortcuts.
  useUndoShortcuts();
  const { t, language } = useI18n();
  // Calibration screenshots are measured in pixels: they always get the
  // default layout, and the chrome that would change it is not drawn.
  const calibration = useSearchParams()[0].get("calibration") === "1";
  const { layout, setSide, setCollapsed, setWidth, setSnap, setTab, toggleSection, reset } = useWorkspaceLayout(calibration);
  const [layersFolded, setLayersFolded] = useState(false);
  const row = useRef<HTMLDivElement>(null);

  // Which layout is on screen, watched rather than read once: a phone turned
  // on its side crosses this, and so does the e2e suite resizing the window.
  const [wide, setWide] = useState(() => {
    try {
      return window.matchMedia(WIDE_QUERY).matches;
    } catch {
      return true;
    }
  });
  useEffect(() => {
    let query: MediaQueryList;
    try {
      query = window.matchMedia(WIDE_QUERY);
    } catch {
      return;
    }
    const onChange = () => setWide(query.matches);
    onChange();
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);

  const onResizePointerDown = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      const bounds = row.current?.getBoundingClientRect();
      if (!bounds) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      const onMove = (move: PointerEvent) => setWidth(widthFromDrag(layout.side, move.clientX, bounds.left, bounds.right));
      const onUp = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
      };
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    },
    [layout.side, setWidth],
  );

  const en = language === "en";
  const [focus, setFocus] = useState(false);
  const [panels, setPanels] = useState(false);
  const toggleFocus = useCallback(() => {
    setPanels(false);
    setFocus(value => !value);
  }, []);
  const canFocus = !calibration && !!(document || banner);
  useEffect(() => {
    if (!canFocus) return;
    const keyboard = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat || event.altKey || event.ctrlKey || event.metaKey ||
          window.document.querySelector('[role="dialog"],[role="alertdialog"],[role="menu"]') ||
          (event.target instanceof HTMLElement && event.target.closest('input,textarea,select,[contenteditable]:not([contenteditable=false])'))) return;
      if (event.key.toLowerCase() === "f" || (focus && event.key === "Escape")) {
        event.preventDefault();
        toggleFocus();
      }
    };
    window.addEventListener("keydown", keyboard);
    return () => window.removeEventListener("keydown", keyboard);
  }, [canFocus, focus, toggleFocus]);
  const focused = canFocus && focus;
  useEffect(() => {
    if (!focused) return;
    const body = window.document.body;
    const previous = body.style.overflow;
    body.style.overflow = "hidden";
    return () => {body.style.overflow = previous;};
  }, [focused]);
  const hidePanels = focused && !panels;
  const focusText = focused ? (en ? "Exit focus" : "離開專注") : (en ? "Focus" : "專注設計");
  const focusControls = canFocus && <>
    {focused && <button data-testid="focus-panels" type="button" aria-pressed={panels}
      title={en?"Panels":"操作面板"} aria-label={en?"Panels":"操作面板"} className="rounded-md p-2 hover:bg-stone-100 aria-pressed:bg-teal-100"
      onClick={()=>setPanels(show=>!show)}><Columns2 size={15}/></button>}
    <button type="button" data-testid="focus-mode" aria-pressed={focused} aria-keyshortcuts="F" title={focusText+" (F)"} aria-label={focusText}
      onClick={toggleFocus} className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1.5 text-xs hover:bg-stone-100 aria-pressed:bg-teal-50 aria-pressed:text-teal-900">
      {focused ? <Minimize size={15}/> : <Maximize size={15}/>}<span className="hidden sm:inline">{focusText}</span>
    </button>
  </>;
  const [exportHost, setExportHost] = useState<HTMLDivElement | null>(null);
  return (
    <WorkspaceProvider value={{ focusControls, exportHost, setExportHost, wide, tab: layout.tab, setTab, sections: layout.sections, toggleSection }}>
      <div data-testid="design-workspace" data-editor-workspace="" data-focused={focused} className={cn("flex flex-col bg-background",
        focused ? "fixed inset-0 z-50 h-[100dvh]" : "h-[calc(100vh-var(--site-header-height))]",
      )}>
        {banner}
        {/* Suppressed under calibration with the rest of the chrome: the bar has
            height, and every render baseline is measured in pixels. */}
        {document && !calibration && (
          <DocumentBar
            name={document.name}
            saveStatus={document.saveStatus}
            designsLink={document.designsLink}
            onLoadLatest={document.onLoadLatest}
            onOverwrite={document.onOverwrite}
            side={layout.side}
            onDock={() => setSide(layout.side === "right" ? "left" : "right")}
            onCollapse={() => setCollapsed(true)}
            onReset={()=>{ setLayersFolded(false); reset(); }}
          />
        )}
        <div
          ref={row}
          data-testid="workspace"
          data-side={layout.side}
          data-collapsed={layout.collapsed}
          data-width={layout.widthPx}
          data-wide={wide}
          className={cn("flex flex-1 min-h-0 flex-col", layout.side === "left" ? "lg:flex-row-reverse" : "lg:flex-row")}
        >
          {wide && layerPanel && !calibration && (
            <aside aria-label={t("editor.layers.title")} data-testid="workspace-layers"
              className={cn("relative flex min-h-0 shrink-0 flex-col border-border bg-background", hidePanels && "hidden",
                layout.side==="right" ? "border-r" : "border-l",
                layersFolded ? "w-10" : "w-[clamp(256px,21vw,320px)]")}>
              <button type="button" aria-label={t("editor.layers.title")} title={t("editor.layers.title")}
                aria-expanded={!layersFolded} onClick={()=>setLayersFolded(v=>!v)}
                className="absolute right-1 top-1 z-10 rounded p-2 hover:bg-secondary">
                <Layers size={16}/>
              </button>
              <div className={layersFolded ? "hidden" : "flex min-h-0 flex-1 flex-col"}>{layerPanel}</div>
            </aside>
          )}
          {/* `min-w-0`: the canvas keeps its own width, and without this the
              viewport column refuses to shrink and pushes the panel off-screen
              when it is widened. */}
          <div className="flex flex-col flex-1 min-h-0 min-w-0">{viewport}</div>

          {layout.collapsed ? (
            <div
              data-testid="workspace-rail"
              className={cn(
                "flex shrink-0 items-center justify-center border-border bg-background", hidePanels && "hidden",
                "border-t py-1 lg:w-10 lg:flex-col lg:border-t-0 lg:py-2",
                layout.side === "left" ? "lg:border-r" : "lg:border-l",
              )}
            >
              <button
                type="button"
                data-testid="workspace-expand"
                aria-label={t("editor.workspace.expand")}
                title={t("editor.workspace.expand")}
                onClick={() => setCollapsed(false)}
                className="flex h-7 w-7 items-center justify-center text-muted-foreground transition-colors hover:text-foreground"
              >
                <PanelRightOpen className="h-4 w-4" strokeWidth={1.5} />
              </button>
            </div>
          ) : wide ? (
            <div
              data-testid="workspace-panel"
              style={{ ["--workspace-panel-width" as string]: `${layout.widthPx}px` }}
              className={cn(
                "relative flex w-[var(--workspace-panel-width)] shrink-0 flex-col border-border bg-background", hidePanels && "hidden",
                layout.side === "left" ? "border-r" : "border-l",
              )}
            >
              {/* U7 moved the chrome buttons into the document bar's workspace
                  menu, which left a bar holding one word; U5 folded that word
                  into the layers dock's own header, so the panel is its content
                  and nothing else. */}
              <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden">{panel}</div>

              {!calibration && (
                // The handle sits on the panel's inner edge; a drag away from the
                // panel's own side makes it wider.
                <div
                  data-testid="workspace-resize"
                  role="separator"
                  aria-orientation="vertical"
                  aria-label={t("editor.workspace.resize")}
                  onPointerDown={onResizePointerDown}
                  className={cn(
                    "absolute inset-y-0 z-10 hidden w-1.5 cursor-col-resize bg-transparent hover:bg-foreground/10 lg:block",
                    layout.side === "left" ? "right-0" : "left-0",
                  )}
                />
              )}
            </div>
          ) : (
            <div className={hidePanels ? "hidden" : "contents"}>
            <BottomSheet rowRef={row} snap={layout.snap} onSnap={setSnap} tab={layout.tab} onTab={setTab}>
              {layout.tab==="layers" && layerPanel}
              {panel}
            </BottomSheet>
            </div>
          )}
        </div>

        {/* Full width under the viewport and the controls both (E2 §3.4 item 6).
            Its height comes off the row above it, so the canvas is exactly as
            tall as it was when the strip lived inside the viewport column — and
            on a phone, opening it shrinks the sheet rather than the model. */}
        {!calibration && strip}
      </div>
    </WorkspaceProvider>
  );
}
