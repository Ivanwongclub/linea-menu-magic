import type { ReactNode } from "react";

export function Example({
  id, title, description, source, code, children,
}: {
  id: string;
  title: string;
  description: string;
  source: string;
  code: string;
  children: ReactNode;
}) {
  return (
    <article id={id} aria-labelledby={`${id}-title`} className="min-w-0 scroll-mt-6 border border-border">
      <header className="border-b border-border px-4 py-5 sm:px-6">
        <h3 id={`${id}-title`} className="text-lg font-semibold">{title}</h3>
        <p className="mt-1 text-sm text-muted-foreground">{description}</p>
      </header>
      <div className="min-w-0 p-4 sm:p-6">{children}</div>
      <details className="border-t border-border bg-secondary px-4 py-3 sm:px-6">
        <summary className="w-fit cursor-pointer text-sm font-medium">Source and usage</summary>
        <p className="mt-3 break-words font-mono text-xs text-muted-foreground">{source}</p>
        <pre className="mt-2 whitespace-pre-wrap break-words text-xs"><code>{code}</code></pre>
      </details>
    </article>
  );
}
