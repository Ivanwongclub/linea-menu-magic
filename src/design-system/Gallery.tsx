import type { ReactNode } from "react";
import BrandWordmark from "@/components/layout/BrandWordmark";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Toaster } from "@/components/ui/sonner";
import { Foundations } from "./Foundations";
import { Components } from "./Components";
import { Patterns } from "./Patterns";

const sections = [
  { id: "foundations", name: "Foundations", content: <Foundations /> },
  { id: "components", name: "Components", content: <Components /> },
  { id: "patterns", name: "Patterns", content: <Patterns /> },
];

function Section({ id, name, children }: { id: string; name: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="min-w-0 scroll-mt-6">
      <h2 id={`${id}-title`} className="mb-4 text-2xl font-semibold tracking-tight">{name}</h2>
      {children}
    </section>
  );
}

export function Gallery() {
  return (
    <TooltipProvider>
      <a href="#gallery" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:bg-background focus:p-3 focus:ring-2">
        Skip to gallery
      </a>
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-8">
          <BrandWordmark compact />
          <nav aria-label="Gallery sections" className="flex flex-wrap gap-x-5 gap-y-1 text-sm font-medium">
            {sections.map(({ id, name }) => (
              <a key={id} href={`#${id}`} className="py-2 underline-offset-4 hover:underline focus-visible:underline">{name}</a>
            ))}
          </nav>
        </div>
      </header>
      <main id="gallery" tabIndex={-1} className="mx-auto max-w-7xl px-4 pb-16 sm:px-8">
        <div className="max-w-3xl py-8 sm:py-12">
          <h1 className="text-3xl font-bold tracking-tight sm:text-5xl">WIN-CYC design system</h1>
          <p className="mt-3 text-body-md text-muted-foreground">
            Explore the foundations and React components behind the public catalogue, Designer Studio, and catalogue administration.
          </p>
        </div>
        <div className="grid gap-10">
          {sections.map(({ id, name, content }) => <Section key={id} id={id} name={name}>{content}</Section>)}
        </div>
      </main>
      <Toaster />
    </TooltipProvider>
  );
}
