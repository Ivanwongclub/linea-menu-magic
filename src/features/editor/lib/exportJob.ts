export type ExportStage = "prepare" | "layout" | "finish" | "pack" | "review" | "ready";
export type ExportProgress = { stage: ExportStage; percent: number };
export type ExportJob = {
  signal: AbortSignal;
  report: (progress: ExportProgress) => void;
};

// A microtask alone cannot let the browser paint or dispatch a cancel click.
// Report completed work, not elapsed time. A single GPU pass is indivisible.
// Chrome clamps nested timers. Yield to input without adding a timer
// delay to every batch, including repeated percentages on very large jobs.
export function yieldToEditor() {
  const scheduler = (globalThis as { scheduler?: { yield?(): Promise<void> } }).scheduler;
  return scheduler?.yield?.() ?? new Promise<void>((resolve) => setTimeout(resolve, 0));
}

export async function checkpoint(job: ExportJob | undefined, stage: ExportStage, percent: number) {
  if (!job) return;
  job.signal.throwIfAborted();
  job.report({ stage, percent: Math.floor(percent) });
  await yieldToEditor();
  job.signal.throwIfAborted();
}
