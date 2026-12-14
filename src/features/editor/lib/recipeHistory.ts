/**
 * Undo history over whole-recipe snapshots (4i R2). Pure: the store calls
 * these, the node tests load them directly (type-only imports).
 */
import type { DraftRecipe } from "./recipe";

/** Undo depth. */
export const HISTORY_LIMIT = 50;

export interface History<TContext = null> {
  recipe: DraftRecipe;
  past: DraftRecipe[];
  future: DraftRecipe[];
  /** The recipe as of the last commit. */
  checkpoint: DraftRecipe;
  /** Non-recipe inputs that define the rendered document (for example a pinned version snapshot). */
  context: TContext;
  pastContexts: TContext[];
  futureContexts: TContext[];
  checkpointContext: TContext;
}

export function sameRecipe(a: DraftRecipe, b: DraftRecipe): boolean {
  return a === b || JSON.stringify(a) === JSON.stringify(b);
}

function sameContext<T>(a: T, b: T): boolean {
  return a === b || JSON.stringify(a) === JSON.stringify(b);
}

export function startHistory<TContext = null>(recipe: DraftRecipe, context: TContext = null as TContext): History<TContext> {
  return { recipe, past: [], future: [], checkpoint: recipe, context, pastContexts: [], futureContexts: [], checkpointContext: context };
}

/** Pushes the checkpoint if the recipe or its render context moved. */
export function commitHistory<TContext>(h: History<TContext>): History<TContext> {
  const sameCheckpoint = sameRecipe(h.recipe, h.checkpoint) && sameContext(h.context, h.checkpointContext);
  if (h.recipe === h.checkpoint && sameContext(h.context, h.checkpointContext)) return h;
  if (sameCheckpoint) return { ...h, recipe: h.checkpoint, context: h.checkpointContext };
  return {
    recipe: h.recipe,
    past: [...h.past, h.checkpoint].slice(-HISTORY_LIMIT),
    future: [],
    checkpoint: h.recipe,
    context: h.context,
    pastContexts: [...h.pastContexts, h.checkpointContext].slice(-HISTORY_LIMIT),
    futureContexts: [],
    checkpointContext: h.context,
  };
}

/** A discrete recipe change: settle any live edit first, then record this one. */
export function applyDiscrete<TContext>(h: History<TContext>, next: (recipe: DraftRecipe) => DraftRecipe): History<TContext> {
  const settled = commitHistory(h);
  const recipe = next(settled.recipe);
  return recipe === settled.recipe ? settled : commitHistory({ ...settled, recipe });
}

/** A discrete document transition, such as restoring a version's recipe and pinned render inputs. */
export function applyDocumentDiscrete<TContext>(h: History<TContext>, recipe: DraftRecipe, context: TContext): History<TContext> {
  const settled = commitHistory(h);
  if (sameRecipe(recipe, settled.recipe) && sameContext(context, settled.context)) return settled;
  return commitHistory({ ...settled, recipe, context });
}

export function undoHistory<TContext>(h: History<TContext>): History<TContext> {
  const settled = commitHistory(h);
  if (settled.past.length === 0) return settled;
  const previous = settled.past[settled.past.length - 1];
  const previousContext = settled.pastContexts[settled.pastContexts.length - 1] ?? null as TContext;
  return {
    recipe: previous,
    checkpoint: previous,
    past: settled.past.slice(0, -1),
    future: [settled.recipe, ...settled.future],
    context: previousContext,
    pastContexts: settled.pastContexts.slice(0, -1),
    futureContexts: [settled.context, ...settled.futureContexts],
    checkpointContext: previousContext,
  };
}

export function redoHistory<TContext>(h: History<TContext>): History<TContext> {
  if (!sameRecipe(h.recipe, h.checkpoint) || !sameContext(h.context, h.checkpointContext) || h.future.length === 0) return h;
  const [next, ...rest] = h.future;
  const [nextContext, ...contextRest] = h.futureContexts;
  return {
    recipe: next,
    checkpoint: next,
    past: [...h.past, h.recipe].slice(-HISTORY_LIMIT),
    future: rest,
    context: nextContext ?? null as TContext,
    pastContexts: [...h.pastContexts, h.context].slice(-HISTORY_LIMIT),
    futureContexts: contextRest,
    checkpointContext: nextContext ?? null as TContext,
  };
}

/** Undo is available when there is history or an uncommitted edit; redo only from a settled state. */
export const canUndo = <TContext>(h: History<TContext>) => h.past.length > 0 || !sameRecipe(h.recipe, h.checkpoint) || !sameContext(h.context, h.checkpointContext);
export const canRedo = <TContext>(h: History<TContext>) => h.future.length > 0 && sameRecipe(h.recipe, h.checkpoint) && sameContext(h.context, h.checkpointContext);
