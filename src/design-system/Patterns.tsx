import { useRef, useState } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { translations, type AppLanguage } from "@/features/i18n/translations";
import { AdminCatalogue, Catalogue, SavedLibrary } from "./CataloguePatterns";
import { EditorPattern } from "./EditorPattern";
import { Example } from "./Example";

const states = [
  { value: "loading", label: "Loading" },
  { value: "empty", label: "Empty collection" },
  { value: "error", label: "Load failed" },
  { value: "loaded", label: "Loaded" },
  { value: "saving", label: "Saving" },
  { value: "saved", label: "Saved" },
  { value: "save-error", label: "Save failed" },
] as const;

type DemoState = (typeof states)[number]["value"];

const languages = [
  { code: "en", label: "English" },
  { code: "zh-Hant", label: "繁體中文" },
  { code: "zh-Hans", label: "简体中文" },
] as const;

export function Patterns() {
  return (
    <div className="grid min-w-0 gap-5">
      <Example
        id="catalogue"
        title="Public catalogue"
        description="Search by name or SKU, choose a category, or open a trim for more detail."
        source="src/pages/Products.tsx · src/pages/ProductDetail.tsx"
        code={'<Input type="search" value={query} onChange={handleQuery} />\n<p role="status">{resultCount} trims</p>'}
      >
        <Catalogue />
      </Example>
      <Example
        id="workspace"
        title="Workspace library"
        description="Save or remove a trim. The bookmark exposes its selected state and the count updates."
        source="src/pages/DesignerStudioWorkspace.tsx · src/components/designer-studio/LibraryItemCard.tsx"
        code={'<Button aria-label="Save metal button" aria-pressed={saved} onClick={toggleSaved}>…</Button>'}
      >
        <SavedLibrary />
      </Example>
      <Example
        id="catalogue-admin"
        title="Catalogue admin table"
        description="Sort by product name. Lifecycle labels use text and a distinct badge treatment."
        source="src/pages/admin/AdminProducts.tsx · src/components/ui/table.tsx"
        code={'<TableHead aria-sort={sortDirection}>\n  <Button onClick={toggleSort}>Product</Button>\n</TableHead>'}
      >
        <AdminCatalogue />
      </Example>
      <Example
        id="editor"
        title="3D Editor layout"
        description="Below 1024 px the controls stack beneath the viewport. At 1024 px they dock beside it. Change Width using the track or the numeric field."
        source="src/features/editor/components/workspace/WorkspaceShell.tsx · src/features/editor/components/controls/ValueSlider.tsx"
        code={'<ValueSlider id="part-width" label="Width" value={width}\n  min={20} max={32} hardMin={20} hardMax={32} unit="mm" onChange={setWidth} />'}
      >
        <EditorPattern />
      </Example>
      <Example
        id="system-states"
        title="Loading, empty, error, and save"
        description="Select a task state. In the two failure states, Retry resolves the sample operation."
        source="src/App.tsx · src/components/ui/{alert,skeleton}.tsx · src/features/editor/components/workspace/DocumentBar.tsx"
        code={'<p role="status">Saving design…</p>\n<Alert variant="destructive">…</Alert>'}
      >
        <SystemStates />
      </Example>
      <Example
        id="languages"
        title="Language and text fit"
        description="Inspect existing Workspace, library, and editor strings at the current viewport width."
        source="src/features/i18n/translations.ts · docs/naming.md"
        code={'<section lang={language}>\n  <h4>{t("workspace.library.title")}</h4>\n</section>'}
      >
        <LanguagePreview />
      </Example>
    </div>
  );
}

function SystemStates() {
  const [state, setState] = useState<DemoState>("loading");
  const statePicker = useRef<HTMLButtonElement>(null);

  function resolve(next: "loaded" | "saved") {
    setState(next);
    statePicker.current?.focus();
  }

  return (
    <div className="grid gap-4">
      <div className="grid max-w-xs gap-2">
        <Label htmlFor="gallery-state">Preview state</Label>
        <Select value={state} onValueChange={(value: DemoState) => setState(value)}>
          <SelectTrigger id="gallery-state" ref={statePicker} className="border-muted-foreground"><SelectValue /></SelectTrigger>
          <SelectContent>{states.map(({ value, label }) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      <div className="min-h-32 border border-border p-4">
        {state === "loading" && (
          <div>
            <p role="status" className="mb-3 text-sm">Loading library…</p>
            <div aria-hidden="true" className="space-y-2">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-4 w-1/2" />
            </div>
          </div>
        )}
        {state === "empty" && (
          <div>
            <p role="status" className="text-sm">Your library is empty.</p>
            <Button asChild className="mt-3" variant="outline"><a href="#catalogue">Browse trims</a></Button>
          </div>
        )}
        {state === "error" && (
          <Alert variant="destructive">
            <AlertTitle>Library could not load</AlertTitle>
            <AlertDescription>Retry to load your saved trims.</AlertDescription>
            <Button variant="outline" className="mt-3" onClick={() => resolve("loaded")}>Retry loading</Button>
          </Alert>
        )}
        {state === "loaded" && <p className="text-sm" role="status">Library loaded. 1 saved trim.</p>}
        {state === "saving" && <p className="text-sm" role="status">Saving design…</p>}
        {state === "saved" && <p className="text-sm" role="status">Design saved.</p>}
        {state === "save-error" && (
          <Alert variant="destructive">
            <AlertTitle>Design could not be saved</AlertTitle>
            <AlertDescription>Your changes are still in this preview.</AlertDescription>
            <Button variant="outline" className="mt-3" onClick={() => resolve("saved")}>Retry saving</Button>
          </Alert>
        )}
      </div>
    </div>
  );
}

function LanguagePreview() {
  const [language, setLanguage] = useState<AppLanguage>("en");
  const copy = translations[language];
  return (
    <div className="grid gap-4">
      <div className="grid max-w-xs gap-2">
        <Label htmlFor="gallery-language">Preview language</Label>
        <Select value={language} onValueChange={(value: AppLanguage) => setLanguage(value)}>
          <SelectTrigger id="gallery-language" className="border-muted-foreground"><SelectValue /></SelectTrigger>
          <SelectContent>
            {languages.map(({ code, label }) => <SelectItem key={code} value={code}><span lang={code}>{label}</span></SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      <div lang={language} className="min-w-0 max-w-sm border border-border p-4">
        <h4 className="font-semibold">{copy["workspace.library.title"]}</h4>
        <div className="mt-3 flex flex-wrap gap-2 text-sm">
          <span className="border border-border px-3 py-2">{copy["workspace.library.savedLibrary"]}</span>
          <span className="border border-border px-3 py-2">{copy["workspace.library.clearFilters"]}</span>
        </div>
        <p className="mt-3 text-sm text-muted-foreground">{copy["editor.workspace.dockRight"]}</p>
      </div>
    </div>
  );
}
