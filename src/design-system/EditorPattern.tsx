import { useState } from "react";
import { PanelsTopLeft } from "lucide-react";
import modelPreview from "@/assets/products/belt-buckle.jpg";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ValueSlider } from "@/features/editor/components/controls/ValueSlider";

export function EditorPattern() {
  const [width, setWidth] = useState(25);

  return (
    <div className="border border-border">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-3">
        <h4 className="flex items-center gap-2 text-sm font-medium"><PanelsTopLeft aria-hidden="true" size={16} /> Brass buckle</h4>
        <Badge variant="outline">Draft</Badge>
      </header>
      <div className="flex min-w-0 flex-col lg:flex-row">
        <figure data-editor-viewport className="relative min-h-[200px] min-w-0 flex-1 bg-secondary">
          <img src={modelPreview} alt="Brass buckle used as the static viewport example" loading="lazy" className="absolute inset-0 size-full object-cover" />
          <figcaption className="absolute bottom-3 left-3 bg-background px-2 py-1 text-xs font-medium">Viewport sample</figcaption>
        </figure>
        <aside
          aria-label="Editor controls"
          data-editor-controls
          className="min-w-0 border-t border-border lg:w-80 lg:shrink-0 lg:border-l lg:border-t-0"
        >
          <div className="flex items-center justify-center border-b border-border px-3 py-2 text-xs text-muted-foreground lg:justify-start">
            <span className="lg:hidden">Control sheet</span>
            <span className="hidden lg:inline">Docked controls</span>
          </div>
          <Tabs defaultValue="properties" className="p-3">
            <TabsList aria-label="Editor control panels" className="h-auto max-w-full flex-wrap justify-start">
              <TabsTrigger value="layers">Layers</TabsTrigger>
              <TabsTrigger value="properties">Properties</TabsTrigger>
              <TabsTrigger value="checks">Check</TabsTrigger>
            </TabsList>
            <TabsContent value="layers" className="pt-3 text-sm">Brass buckle body · Selected</TabsContent>
            <TabsContent value="properties" className="pt-3">
              <ValueSlider id="gallery-buckle-width" label="Width" value={width} min={20} max={32} hardMin={20} hardMax={32} unit="mm" onChange={setWidth} testId="gallery-buckle-width" />
            </TabsContent>
            <TabsContent value="checks" className="pt-3 text-sm">Width is within the sample range.</TabsContent>
          </Tabs>
        </aside>
      </div>
    </div>
  );
}
