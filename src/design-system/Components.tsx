import { useRef, useState, type FormEvent } from "react";
import { SlidersHorizontal } from "lucide-react";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { toast } from "@/components/ui/sonner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { FinishSwatch } from "@/features/finishes/FinishSwatch";
import type { FinishMaterial } from "@/features/finishes/swatch";
import { Example } from "./Example";

const finishes: { name: string; material: FinishMaterial }[] = [
  { name: "Brushed brass", material: { hex_approx: "#c19a57", metalness: 1, roughness: 0.32, anisotropy: 0.8 } },
  { name: "Polished nickel", material: { hex_approx: "#a6a9ab", metalness: 1, roughness: 0.09, anisotropy: 0 } },
  { name: "Matt black", material: { hex_approx: "#323337", metalness: 0, roughness: 0.62, anisotropy: 0 } },
  { name: "Gloss red", material: { hex_approx: "#981f31", metalness: 0, roughness: 0.12, anisotropy: 0 } },
];

export function Components() {
  return (
    <div className="grid min-w-0 gap-5">
      <Example
        id="form"
        title="Buttons and form controls"
        description="A primary action submits the form. Validation keeps entered information and focuses the field that needs correction."
        source="src/components/ui/{button,input,label,select,textarea,checkbox,sonner}.tsx"
        code={'<Label htmlFor="design-name">Design name</Label>\n<Input id="design-name" required />\n<Button type="submit">Save draft</Button>'}
      >
        <DesignForm />
      </Example>
      <Example
        id="navigation-controls"
        title="Tabs and menus"
        description="Tabs keep related views together. A menu groups secondary actions."
        source="src/components/ui/{tabs,dropdown-menu}.tsx"
        code={'<TabsTrigger value="details">Details</TabsTrigger>\n<DropdownMenuItem>Duplicate draft</DropdownMenuItem>'}
      >
        <NavigationControls />
      </Example>
      <Example
        id="overlays"
        title="Dialogs and sheets"
        description="Use a dialog for a short task, a sheet for additional context, and an alert dialog to confirm deletion."
        source="src/components/ui/{dialog,sheet,alert-dialog}.tsx"
        code={'<AlertDialogTrigger asChild>\n  <Button variant="destructive">Delete draft</Button>\n</AlertDialogTrigger>'}
      >
        <Overlays />
      </Example>
      <Example
        id="finish-swatches"
        title="Status badges and finish swatches"
        description="Lifecycle status is written out. The swatches use the same material renderer as the finish library."
        source="src/components/ui/badge.tsx · src/features/finishes/FinishSwatch.tsx"
        code={'<Badge variant="published">Published</Badge>\n<FinishSwatch finish={finish} title="Brushed brass" />'}
      >
        <div className="flex flex-wrap gap-2">
          <Badge variant="published">Published</Badge>
          <Badge variant="draft">Draft</Badge>
          <Badge variant="archived">Archived</Badge>
        </div>
        <ul className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-4">
          {finishes.map(({ name, material }) => (
            <li key={name} className="min-w-0">
              <FinishSwatch finish={material} title={name} className="aspect-[4/3] border border-border" />
              <p className="mt-2 text-sm">{name}</p>
            </li>
          ))}
        </ul>
      </Example>
    </div>
  );
}

function DesignForm() {
  const [name, setName] = useState("");
  const [category, setCategory] = useState("buttons");
  const [invalid, setInvalid] = useState(false);
  const [saved, setSaved] = useState("");
  const nameInput = useRef<HTMLInputElement>(null);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setInvalid(true);
      setSaved("");
      nameInput.current?.focus();
      return;
    }
    setInvalid(false);
    setSaved(`Saved “${trimmed}” in this preview.`);
    toast.success("Draft saved");
  }

  return (
    <form onSubmit={submit} noValidate className="grid max-w-2xl gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid content-start gap-2">
          <Label htmlFor="gallery-design-name">Design name <span className="text-muted-foreground">(required)</span></Label>
          <Input
            id="gallery-design-name"
            ref={nameInput}
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              if (invalid && event.target.value.trim()) setInvalid(false);
            }}
            required
            aria-invalid={invalid || undefined}
            aria-describedby={invalid ? "gallery-design-error" : undefined}
            className="border-muted-foreground aria-[invalid=true]:border-destructive"
          />
          {invalid && <p id="gallery-design-error" className="text-sm font-medium">Enter a design name.</p>}
        </div>
        <div className="grid content-start gap-2">
          <Label htmlFor="gallery-design-category">Category</Label>
          <Select value={category} onValueChange={setCategory}>
            <SelectTrigger id="gallery-design-category" className="border-muted-foreground"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="buttons">Buttons</SelectItem>
              <SelectItem value="hardware">Hardware</SelectItem>
              <SelectItem value="zippers">Zippers</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="gallery-design-notes">Notes <span className="text-muted-foreground">(optional)</span></Label>
        <Textarea id="gallery-design-notes" rows={2} className="border-muted-foreground" />
      </div>
      <div className="flex items-center gap-3">
        <Checkbox id="gallery-include-swatch" className="h-6 w-6" />
        <Label className="py-1" htmlFor="gallery-include-swatch">Include finish reference</Label>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit">Save draft</Button>
        <Button type="button" variant="outline" onClick={() => {
          setName("");
          setCategory("buttons");
          setInvalid(false);
          setSaved("");
        }} disabled={!name && !invalid && !saved && category === "buttons"}>
          Clear name and category
        </Button>
      </div>
      <p className="min-h-5 text-sm">{saved}</p>
    </form>
  );
}

function NavigationControls() {
  const [message, setMessage] = useState("");
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-start gap-4">
        <Tabs defaultValue="details" className="min-w-0">
          <TabsList aria-label="Design information">
            <TabsTrigger value="details">Details</TabsTrigger>
            <TabsTrigger value="versions">Versions</TabsTrigger>
          </TabsList>
          <TabsContent value="details" className="text-sm">Buckle concept · 25 mm</TabsContent>
          <TabsContent value="versions" className="text-sm">Version 1 · Initial draft</TabsContent>
        </Tabs>
        <DropdownMenu>
          <DropdownMenuTrigger asChild><Button variant="secondary">More actions</Button></DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <DropdownMenuItem onSelect={() => setMessage("A copy is ready in this preview.")}>Duplicate draft</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setMessage("Size 25 mm · Brushed brass")}>Show specifications</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <p className="min-h-5 text-sm" role="status">{message}</p>
    </div>
  );
}

function Overlays() {
  const [deleted, setDeleted] = useState(false);
  const deleteTrigger = useRef<HTMLButtonElement>(null);
  const restoreButton = useRef<HTMLButtonElement>(null);
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap gap-3">
        <Dialog>
          <DialogTrigger asChild><Button variant="outline">View finish</Button></DialogTrigger>
          <DialogContent className="w-[calc(100%-2rem)] pr-10">
            <DialogTitle>Brushed brass</DialogTitle>
            <DialogDescription>Directional brushing softens reflected highlights.</DialogDescription>
            <DialogFooter><DialogClose asChild><Button>Done</Button></DialogClose></DialogFooter>
          </DialogContent>
        </Dialog>
        <Sheet>
          <Tooltip>
            <TooltipTrigger asChild>
              <SheetTrigger asChild>
                <Button variant="outline" size="icon" aria-label="Open filter guide"><SlidersHorizontal aria-hidden="true" /></Button>
              </SheetTrigger>
            </TooltipTrigger>
            <TooltipContent>Filter guide</TooltipContent>
          </Tooltip>
          <SheetContent className="overflow-auto pr-10">
            <SheetTitle>Filter guide</SheetTitle>
            <SheetDescription className="mt-2">Choose a product category to narrow the results. Use All categories to clear it.</SheetDescription>
          </SheetContent>
        </Sheet>
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button ref={deleteTrigger} variant="destructive" disabled={deleted}>Delete draft</Button>
          </AlertDialogTrigger>
          <AlertDialogContent
            className="w-[calc(100%-2rem)]"
            onCloseAutoFocus={(event) => {
              if (restoreButton.current) {
                event.preventDefault();
                restoreButton.current.focus();
              }
            }}
          >
            <AlertDialogTitle>Delete Brass buckle draft?</AlertDialogTitle>
            <AlertDialogDescription>The sample draft will be removed from this preview.</AlertDialogDescription>
            <AlertDialogFooter>
              <AlertDialogCancel>Keep draft</AlertDialogCancel>
              <AlertDialogAction
                className={buttonVariants({ variant: "destructive" })}
                onClick={() => setDeleted(true)}
              >
                Delete sample draft
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
      <p className="min-h-5 text-sm" role="status">{deleted ? "Sample draft deleted." : "Brass buckle draft is available."}</p>
      {deleted && (
        <Button ref={restoreButton} variant="outline" className="w-fit" onClick={() => {
          setDeleted(false);
          requestAnimationFrame(() => deleteTrigger.current?.focus());
        }}>
          Restore sample draft
        </Button>
      )}
    </div>
  );
}
