import { Boxes, Focus, Search } from "lucide-react";
import { Example } from "./Example";

const colors = [
  { name: "Background", token: "background", foreground: "foreground" },
  { name: "Primary", token: "primary", foreground: "primary-foreground" },
  { name: "Secondary", token: "secondary", foreground: "secondary-foreground" },
  { name: "Muted", token: "muted", foreground: "muted-foreground" },
  { name: "Accent", token: "accent", foreground: "accent-foreground" },
  { name: "Destructive", token: "destructive", foreground: "destructive-foreground" },
];

export function Foundations() {
  return (
    <div className="grid min-w-0 gap-5">
      <Example
        id="color"
        title="Semantic color"
        description="The light palette pairs each surface with its foreground. Open the dark token sample to inspect the CSS class."
        source="src/index.css · tailwind.config.ts"
        code={'<div className="bg-primary text-primary-foreground">Primary action</div>'}
      >
        <ColorSamples />
        <details className="mt-4">
          <summary className="w-fit cursor-pointer text-sm font-medium">Dark token sample</summary>
          <div className="dark mt-3 bg-background p-3 text-foreground">
            <ColorSamples />
          </div>
        </details>
      </Example>
      <Example
        id="type-and-layout"
        title="Type, space, and icons"
        description="Poppins with a Chinese sans serif fallback, a compact tool scale, and Lucide icons."
        source="src/index.css · tailwind.config.ts"
        code={'<h2 className="text-display">Material details</h2>\n<p className="text-body-md">Brushed brass</p>'}
      >
        <div className="grid min-w-0 gap-6 md:grid-cols-2">
          <div className="min-w-0 space-y-3">
            <p className="text-3xl font-bold tracking-tight sm:text-4xl">Material details</p>
            <p className="text-body-md">14 px body · Compare trim options and finishes</p>
            <p className="text-label font-medium uppercase tracking-label text-muted-foreground">11 px label · Trim library</p>
          </div>
          <div className="space-y-3">
            <div className="flex flex-wrap items-end gap-3" aria-label="Spacing samples">
              {[4, 8, 12, 16, 24, 32].map((step) => (
                <div key={step} className="flex flex-col items-center gap-1 font-mono text-xs">
                  <span aria-hidden="true" className="h-3 bg-primary" style={{ width: step }} />
                  <span>{step} px</span>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap gap-3 text-sm">
              <span className="inline-flex items-center gap-1"><Search aria-hidden="true" size={16} /> Search</span>
              <span className="inline-flex items-center gap-1"><Boxes aria-hidden="true" size={16} /> Layers</span>
              <span className="inline-flex items-center gap-1"><Focus aria-hidden="true" size={16} /> Reset view</span>
            </div>
          </div>
        </div>
      </Example>
    </div>
  );
}

function ColorSamples() {
  return (
    <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {colors.map(({ name, token, foreground }) => (
        <li
          key={token}
          className="min-w-0 border border-border px-3 py-4"
          style={{ background: `hsl(var(--${token}))`, color: `hsl(var(--${foreground}))` }}
        >
          <p className="font-medium">{name}</p>
          <p className="break-words font-mono text-xs">--{token}</p>
        </li>
      ))}
    </ul>
  );
}
