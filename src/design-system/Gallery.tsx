import type { ReactNode } from "react";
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
    <div id="gallery">
      <div className="erp-page-heading">
        <div>
          <h1>WIN-CYC design system</h1>
          <p>Foundations and shared React components for the catalogue, Designer Studio, and operations workbench.</p>
        </div>
      </div>
      <nav aria-label="Gallery sections" className="mb-6 flex flex-wrap gap-x-5 gap-y-2 text-sm font-medium">
        {sections.map(({ id, name }) => (
          <a key={id} href={`#${id}`} className="underline underline-offset-4">{name}</a>
        ))}
      </nav>
      <div className="grid gap-10">
        {sections.map(({ id, name, content }) => <Section key={id} id={id} name={name}>{content}</Section>)}
      </div>
    </div>
  );
}
