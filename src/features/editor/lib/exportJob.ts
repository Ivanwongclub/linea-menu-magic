export type ExportStage = "prepare" | "layout" | "finish" | "pack" | "review" | "ready";
export type ExportProgress = { stage: ExportStage; percent: number };
export type ExportJob = {
  signal: AbortSignal;
  report: (progress: ExportProgress) => void;
};

// A microtask alone cannot let the browser paint or dispatch a cancel click.
// Report completed work, not elapsed time. A single GPU pass is indivisible.
export async function checkpoint(job: ExportJob | undefined, stage: ExportStage, percent: number) {
  if (!job) return;
  job.signal.throwIfAborted();
  job.report({ stage, percent: Math.floor(percent) });
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
  job.signal.throwIfAborted();
}
